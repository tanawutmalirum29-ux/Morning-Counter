import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, Raycaster } from 'three';
import { MorningSimulation } from '../src/simulation.js';
import { sampleOrderGrip } from '../src/cafe-world.js';
import { sampleTicketPose, TICKET_SIZE, TICKET_HOME, TICKET_READING } from '../src/ticket-motion.js';
import { createKitchenStage } from '../src/scene.js';

const pose=state=>sampleTicketPose(state,{
  donorGrip:sampleOrderGrip(state),
  handoffGrip:sampleOrderGrip({...state,time:state.currentOrder.acceptedAt??state.time,phase:{...state.phase,progress:.55,elapsed:state.phase.duration*.55}}),
});
function at(phase,progress){const sim=new MorningSimulation();sim.launch();for(let i=0;i<5000&&sim.state.phase.id!==phase;i++)sim.update(.005);assert.equal(sim.state.phase.id,phase);sim.update(Math.max(0,sim.state.phase.duration*progress-sim.state.phase.elapsed));return sim.state;}
// A valid tip ray can still miss a curved phalanx crossing the page. Clip
// complete posed triangles against all six faces of its physical volume.
function triangleCrossesPaper(triangle){
  let polygon=triangle;
  for(const [axis,sign,bound]of [[0,1,.083],[0,-1,.083],[1,1,.117],[1,-1,.117],[2,1,.0011],[2,-1,.0011]]){
    const next=[];
    for(let j=0;j<polygon.length;j++){
      const a=polygon[j],b=polygon[(j+1)%polygon.length],da=a[axis]*sign-bound,db=b[axis]*sign-bound;
      if(da<0)next.push(a);
      if((da<0)!==(db<0)){const u=da/(da-db);next.push(a.map((value,k)=>value+(b[k]-value)*u));}
    }
    polygon=next;if(!polygon.length)return false;
  }
  return true;
}

test('the guest really pinches the same paper until the acceptance contact',()=>{
  for(const phase of ['arrival','accept_order'])for(const progress of [.1,.3,.54]){
    const state=at(phase,progress),paper=pose(state),donor=sampleOrderGrip(state);
    const contact=new Vector3(TICKET_SIZE[0]/2-.002,-TICKET_SIZE[1]/2+.018,0).applyQuaternion(paper.quaternion).add(paper.position);
    assert.ok(contact.distanceTo(donor.position)<1e-10);
    assert.equal(paper.owner,'customer');assert.ok(paper.visible);
  }
});

test('the paper and grip line remain continuous through handoff, reading and clipping',()=>{
  const sim=new MorningSimulation();sim.launch();let previous=pose(sim.state),previousPhase=sim.state.phase.id;
  const boundaries=new Set();
  while(sim.state.phase.id!=='heat_pan'){
    sim.update(.001);const current=pose(sim.state);
    assert.ok(current.position.distanceTo(previous.position)<.003,`${previousPhase}→${sim.state.phase.id} paper teleport`);
    if(sim.state.phase.id!==previousPhase)boundaries.add(`${previousPhase}/${sim.state.phase.id}`);
    previous=current;previousPhase=sim.state.phase.id;
  }
  for(const phase of ['arrival/accept_order','accept_order/read_recipe','read_recipe/clip_ticket','clip_ticket/heat_pan'])assert.ok(boundaries.has(phase));
  assert.ok(previous.position.distanceTo(new Vector3(...TICKET_HOME))<1e-10);
  assert.equal(previous.owner,'rail');
});

test('reading keeps the printed front and natural wrist sides facing the chef',()=>{
  for(const progress of [.002,.05,.1,.18,.5,.9,.95,.999]){
    const state=at('read_recipe',progress),paper=pose(state);
    assert.ok(paper.position.distanceTo(new Vector3(...TICKET_READING))<1e-10);
    assert.equal(paper.held,true);assert.equal(paper.owner,'chef');assert.equal(state.ticket.clipped,false);
    assert.ok(paper.grips.left.x<paper.grips.right.x);
    for(const hand of ['left','right']){
      const local=paper.grips[hand].clone().sub(paper.position).applyQuaternion(paper.quaternion.clone().invert());
      assert.ok(Math.abs(local.y+.084)<1e-10&&Math.abs(local.z)<1e-10);
      const handQ=paper.handQuaternions[hand],normal=new Vector3(0,0,1).applyQuaternion(paper.quaternion);
      const indexToThumb=new Vector3(0,1,0).applyQuaternion(handQ);
      assert.ok(indexToThumb.dot(normal)>.999,'The thumb faces the chef and the index supports the back.');
      const fingerDirection=new Vector3(0,0,1).applyQuaternion(handQ).applyQuaternion(paper.quaternion.clone().invert());
      assert.ok(fingerDirection.y>.99,'Fingers point up from wrists below the paper.');
      assert.ok((hand==='left'?-1:1)*fingerDirection.x<0&&Math.abs(fingerDirection.x)<.10,'Hands turn only slightly inward, without forcing the elbows across the body.');
    }
    if(progress===.5){
      const frontNormal=new Vector3(0,0,1).applyQuaternion(paper.quaternion);
      const towardChef=new Vector3(0,.15,.23).normalize();
      assert.ok(frontNormal.dot(towardChef)>.99,'The same printed front faces the reading camera');
      assert.ok(paper.grips.left.y<paper.position.y-.06,'The thumbs remain at the lower corners, below the method');
    }
  }
});

test('reading is a brief 1.4-second glance and still finishes before clipping',()=>{
  for(const difficulty of ['calm','standard','rush']){
    const sim=new MorningSimulation({difficulty});sim.launch();
    for(let i=0;i<10000&&sim.state.phase.id!=='read_recipe';i++)sim.update(.005);
    assert.equal(sim.state.phase.id,'read_recipe');
    assert.ok(Math.abs(sim.state.phase.duration/sim.state.currentOrder.workingPace-1.4)<1e-10);
    assert.equal(sim.state.ticket.clipped,false);
    sim.update(sim.state.phase.duration);
    assert.equal(sim.state.phase.id,'clip_ticket');
    assert.equal(sim.state.ticket.clipped,false);
    const opened=sim.state.events.find(event=>event.type==='recipe_opened');
    const closed=sim.state.events.find(event=>event.type==='recipe_closed');
    assert.ok(opened&&closed&&opened.time<closed.time);
  }
});

test('the single physical ticket is cleared on the cleanup contact',()=>{
  const sim=new MorningSimulation({deadlineScale:.001});sim.launch();
  for(let i=0;i<5000&&!(sim.state.phase.id==='cleanup'&&sim.state.phase.elapsed>2.21);i++)sim.update(.01);
  assert.equal(sim.state.ticket.visible,false);assert.equal(pose(sim.state).visible,false);
});

test('actual thumb and index skin bracket the sheet with wrists below its lower corners',t=>{
  const original=globalThis.document;
  globalThis.document={createElement(){
    const context=new Proxy({measureText:text=>({width:String(text).length*10}),createImageData:(width,height)=>({data:new Uint8ClampedArray(width*height*4),width,height}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})},{get:(target,key)=>key in target?target[key]:()=>{}});
    return{width:1,height:1,getContext:()=>context};
  }};
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
  const stage=createKitchenStage();t.after(()=>{stage.kitchen.dispose();stage.world.dispose();});
  const vertex=new Vector3();let checked=0;
  for(const [phase,progress]of [['accept_order',.55],['read_recipe',.50],['clip_ticket',.64]]){
    stage.update(at(phase,progress),1,{snap:true});
    const paper=stage.desk.ticket,inverse=paper.matrixWorld.clone().invert();
    const normal=new Vector3(0,0,1).transformDirection(paper.matrixWorld);
    for(const [which,side]of [['left',-1],['right',1]]){
      const hand=stage.kitchen.objects[`${which}Hand`];
      if(!stage.kitchen.objects[`${which}Arm`].visible)continue;
      const frame=hand.userData.contactFrames.paper;
      const toPaper=point=>point.clone().applyMatrix4(hand.matrixWorld).applyMatrix4(inverse);
      const thumb=toPaper(frame.thumbPad),index=toPaper(frame.indexPad),wrist=toPaper(new Vector3());
      assert.ok(thumb.z>.0011&&index.z<-.0011,`${phase}: thumb is in front, index is behind the printed sheet.`);
      assert.ok(wrist.y<-.13&&side*wrist.x>TICKET_SIZE[0]/2&&side*wrist.x<.15,`${phase}: the wrist stays below and outside its lower corner.`);
      const contact=new Vector3(side*.081,-.084,0).applyMatrix4(paper.matrixWorld);
      for(const direction of [1,-1]){
        const hit=new Raycaster(contact,normal.clone().multiplyScalar(direction),0,.01).intersectObject(hand,true).find(hit=>hit.object.isSkinnedMesh);
        assert.ok(hit&&hit.distance>=.0011&&hit.distance<.0017,`${phase}: both real finger surfaces must touch near the 2.2 mm paper.`);
      }
      hand.traverse(mesh=>{
        if(!mesh.isMesh)return;
        const vertices=[];
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
          mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
          vertices.push(vertex.toArray());
          if(Math.abs(vertex.x)<TICKET_SIZE[0]/2&&Math.abs(vertex.y)<TICKET_SIZE[1]/2)
            assert.ok(Math.abs(vertex.z)>=.0011,`${phase}: index hook or skin crosses the sheet at ${vertex.toArray()}.`);
          if(vertex.z>.0011&&Math.abs(vertex.x)<TICKET_SIZE[0]/2)
            assert.ok(vertex.y<-.050,`${phase}: fingers stay below the printed method.`);
        }
        const geometry=mesh.geometry,count=geometry.index?.count||vertices.length;
        for(let i=0;i<count;i+=3){
          const triangle=[0,1,2].map(j=>vertices[geometry.index?geometry.index.getX(i+j):i+j]);
          if([.083,.117,.0011].some((half,axis)=>triangle.every(v=>v[axis]>=half)||triangle.every(v=>v[axis]<=-half)))continue;
          assert.equal(triangleCrossesPaper(triangle),false,`${phase}: the index hook must clear the entire sheet, not just its vertices.`);
        }
      });
      checked++;
    }
  }
  assert.equal(checked,5,'One receiving hand, then both reading and clipping hands are checked.');
});

test('the donor index wraps outside the real paper volume through handoff and release',t=>{
  const original=globalThis.document;
  globalThis.document={createElement(){
    const context=new Proxy({measureText:text=>({width:String(text).length*10}),createImageData:(width,height)=>({data:new Uint8ClampedArray(width*height*4),width,height}),createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})},{get:(target,key)=>key in target?target[key]:()=>{}});
    return{width:1,height:1,getContext:()=>context};
  }};
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
  const stage=createKitchenStage();t.after(()=>{stage.kitchen.dispose();stage.world.dispose();});
  let checked=0;
  for(const progress of [.10,.30,.45,.54,.55,.552,.554,.556,.558,.56,.58,.60,.65,.71]){
    stage.update(at('accept_order',progress),1,{snap:true});
    const inverse=stage.desk.ticket.matrixWorld.clone().invert(),hand=stage.world.guests[0].getObjectByName('Right hand');
    hand.traverse(mesh=>{
      if(!mesh.isMesh)return;
      const geometry=mesh.geometry,vertices=[],vertex=new Vector3();
      for(let i=0;i<geometry.attributes.position.count;i++)vertices.push(mesh.getVertexPosition(i,vertex).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse).toArray());
      const count=geometry.index?.count||vertices.length;
      for(let i=0;i<count;i+=3){
        const triangle=[0,1,2].map(j=>vertices[geometry.index?geometry.index.getX(i+j):i+j]);
        if([.083,.117,.0011].some((half,axis)=>triangle.every(v=>v[axis]>=half)||triangle.every(v=>v[axis]<=-half)))continue;
        assert.equal(triangleCrossesPaper(triangle),false,`accept ${progress}: the donor's real skin crosses the sheet.`);
      }
      checked++;
    });
  }
  assert.ok(checked>=20,'Skin and nails are both checked throughout the transfer.');
});

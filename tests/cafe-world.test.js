import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MorningSimulation,activeServiceState } from '../src/simulation.js';
import { CAFE,createCafeWorld,plateAtTable,routeClearance,routeMetrics,sampleGuestPose,sampleOrderGrip,sampleRoute,sampleServerPose } from '../src/cafe-world.js';

const near=(actual,expected,tolerance=1e-7)=>assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} != ${expected}`);

test('walking routes clear every table, pulled-back chair, wall and counter',()=>{
  for(const kind of ['arrival','seating','service','returning'])for(let i=0;i<3;i++){
    for(let frame=0;frame<=1000;frame++){
      const sample=sampleRoute(kind,i,frame/1000);
      assert.ok(routeClearance(sample.position)>.01,`${kind} ${i} frame ${frame} touches furniture`);
    }
  }
  const distances=routeMetrics();assert.ok(distances.service[2]>8,'The third service route must use the central aisle.');
});

test('each waiting customer starts away from the counter and from the other guests',()=>{
  const sim=new MorningSimulation(),poses=sim.state.orders.map((_,i)=>sampleGuestPose(sim.state,i));
  for(let i=0;i<poses.length;i++){
    assert.ok(poses[i].position.distanceTo(new THREE.Vector3(...CAFE.order))>2);
    for(let j=i+1;j<poses.length;j++)assert.ok(poses[i].position.distanceTo(poses[j].position)>.60);
  }
});

test('seated hips sit on the cushion while bent knees and shoe soles stay above the floor',()=>{
  const world=createCafeWorld(),sim=new MorningSimulation();sim.launch();sim.update(999);world.update(sim.state);
  for(const actor of world.guests){
    const pelvis=actor.getObjectByName('Pelvis');near(pelvis.getWorldPosition(new THREE.Vector3()).y-.085,CAFE.surfaces.chairCushion,.001);
    for(const side of ['Left','Right']){
      const hip=actor.getObjectByName(`${side} hip`).getWorldPosition(new THREE.Vector3());
      const knee=actor.getObjectByName(`${side} knee`).getWorldPosition(new THREE.Vector3());
      const ankle=actor.getObjectByName(`${side} ankle`).getWorldPosition(new THREE.Vector3());
      near(ankle.y-.070,0,.0001);assert.ok(knee.z-hip.z>.32,'Seated thigh should bend forward.');
      assert.ok(knee.y>ankle.y+.30);assert.ok(knee.y<CAFE.tableHeight-.12,'Knee stays below the tabletop.');
    }
  }world.dispose();
});

test('one shared server path keeps both actual palms at the rim grip throughout all three deliveries',()=>{
  const world=createCafeWorld(),sim=new MorningSimulation({seed:29});sim.launch();let frames=0,supported=0,maxError=0,cupError=0;
  const cups=world.mugs.map(m=>m.uuid);
  while(sim.state.status!=='complete'&&frames++<20000){
    sim.update(.04);const checked=world.update(sim.state,.04);maxError=Math.max(maxError,checked.serverHandError);cupError=Math.max(cupError,checked.cupHandError);
    if(['server_pickup','server_walk','customer_receive'].includes(activeServiceState(sim.state)?.phase.id))supported++;
  }
  assert.equal(sim.state.status,'complete');assert.equal(sim.state.orders.filter(o=>o.deliveredAt!==null).length,3);
  assert.ok(supported>500);assert.ok(maxError<.002,`Plate lost palm support by ${maxError} metres`);
  assert.ok(cupError<.002,`Coffee cup lost hand contact by ${cupError} metres`);
  assert.deepEqual(world.mugs.map(m=>m.uuid),cups,'Coffee cups must move as the same physical objects.');world.dispose();
});

function eachActualVertex(root,visit) {
  const vertex=new THREE.Vector3();
  root.traverse(object=>{
    if(!object.isMesh)return;
    for(let i=0;i<object.geometry.attributes.position.count;i++){
      // getVertexPosition includes the posed finger morphs. A bounding box or
      // an IK wrist target alone would miss the fingertip/table regression.
      object.getVertexPosition(i,vertex);vertex.applyMatrix4(object.matrixWorld);visit(vertex,object);
    }
  });
}

test('donor grip samples the real right palm before rendering and releases only at handoff',()=>{
  const world=createCafeWorld(),sim=new MorningSimulation();sim.launch();let contactSamples=0,previous=null;
  while(!['read_recipe','clip_ticket'].includes(sim.state.phase.id)){
    sim.update(.008);const sample=sampleOrderGrip(sim.state),phase=sim.state.phase,p=phase.progress;
    world.update(sim.state);
    const wrist=world.guests[sim.state.index].getObjectByName('Right wrist');
    const actualPalm=new THREE.Vector3(0,-.035,0).applyMatrix4(wrist.matrixWorld);
    assert.ok(actualPalm.distanceTo(sample.palm)<1e-6,'Pure sampling must match this frame, not the previous render.');
    eachActualVertex(world.guests[sim.state.index].getObjectByName('Right shoulder'),point=>{
      const counter=CAFE.counter;
      if(point.x>counter.minX&&point.x<counter.maxX&&point.z>counter.minZ&&point.z<counter.maxZ)
        assert.ok(point.y>=counter.top+.012,'The guest must withdraw above the counter before lowering an open hand.');
    });
    if(phase.id==='accept_order'){
      assert.equal(sample.held,p<.55);contactSamples++;
      if(p<.55){
        const actualPinch=new THREE.Vector3(-.0225,-.08165,.020775).applyMatrix4(wrist.matrixWorld);
        assert.ok(actualPinch.distanceTo(sample.position)<1e-6,'Ticket edge meets the actual thumb/index gap.');
        if(p>.35&&p<.36)for(const direction of [-1,1]){
          const normal=new THREE.Vector3(0,0,direction).applyQuaternion(sample.quaternion);
          const contact=new THREE.Raycaster(sample.position,normal).intersectObject(world.guests[sim.state.index].getObjectByName('Right hand'),true)[0];
          assert.ok(contact?.distance>.00110&&contact.distance<.0014,'Both finger pads must bracket the 2.2 mm physical ticket without passing through it.');
        }
      }
    }
    if(previous&&phase.id==='accept_order')assert.ok(sample.palm.distanceTo(previous)<.018,'The donor arm must not snap away at .55.');
    previous=sample.palm;
  }
  assert.ok(contactSamples>200);world.dispose();
});

test('actual fingers and forearms approach, grip and leave every table above its solid top and plate',()=>{
  const world=createCafeWorld();let minimumSurfaceGap=Infinity,contactFrames=0;
  for(let index=0;index<3;index++)for(const phase of ['server_pickup','customer_receive'])for(let frame=0;frame<=50;frame++){
    const progress=frame/50,state={status:'running',index,time:1.3,phase:{id:phase,progress},orders:[],currentOrder:{id:`customer-${index+1}`,outcome:null}};
    world.update(state);
    for(const side of ['Left','Right']){
      const hand=world.server.getObjectByName(`${side} hand`);
      const shoulder=world.server.getObjectByName(`${side} shoulder`),elbow=world.server.getObjectByName(`${side} elbow`),wrist=world.server.getObjectByName(`${side} wrist`);
      const shoulderPosition=shoulder.getWorldPosition(new THREE.Vector3()),elbowPosition=elbow.getWorldPosition(new THREE.Vector3()),wristPosition=wrist.getWorldPosition(new THREE.Vector3());
      near(shoulderPosition.distanceTo(elbowPosition),.32,1e-6);near(elbowPosition.distanceTo(wristPosition),.30,1e-6);
      eachActualVertex(shoulder,point=>{
        const counter=CAFE.counter,table=CAFE.tables[index];let surface=null;
        if(phase==='server_pickup'&&point.x>counter.minX&&point.x<counter.maxX&&point.z>counter.minZ&&point.z<counter.maxZ)surface=CAFE.surfaces.counter;
        if(phase==='customer_receive'&&Math.hypot(point.x-table[0],point.z-table[2])<CAFE.tableRadius)surface=CAFE.tableHeight;
        if(surface!==null){minimumSurfaceGap=Math.min(minimumSurfaceGap,point.y-surface);assert.ok(point.y>=surface-.0001,`${phase} ${progress}: ${side} fingers penetrated the solid top.`);}
      });
      if(phase==='customer_receive'&&Math.abs(progress-.54)<.0001){
        const plate=plateAtTable(index);let nearestRim=Infinity;
        eachActualVertex(hand,point=>{
          const r=Math.hypot(point.x-plate.x,point.z-plate.z),height=point.y-plate.y;
          // The real plate's highest rim is .016 m. No hand vertex inside
          // its outer radius may cut through the porcelain, even by 1 mm.
          if(r<.129)assert.ok(height>=.016-.0001,'Finger pad penetrated the plate rim.');
          nearestRim=Math.min(nearestRim,Math.hypot(r-.127,height-.016));
        });
        assert.ok(nearestRim<.0015,`The plate is floating ${nearestRim} m away from the finger pads.`);contactFrames++;
      }
    }
  }
  assert.equal(contactFrames,6);assert.ok(minimumSurfaceGap>.01,'Table clearance must include the full fingers, not just their center.');world.dispose();
});

test('all four faces expose inset eyes below the hairline without floating eyeballs',()=>{
  const world=createCafeWorld(),sim=new MorningSimulation();sim.launch();sim.update(1.35);world.update(sim.state);
  for(const actor of [...world.guests,world.server]){
    const head=actor.getObjectByName('Head and expression');
    assert.ok(head.getObjectByName('Sculpted face and jaw'));assert.ok(head.getObjectByName('Nose bridge'));assert.ok(head.getObjectByName('Hair cap with open forehead'));
    for(const side of [-1,1]){
      const origin=new THREE.Vector3(side*.037,.024,.3).applyMatrix4(head.matrixWorld),direction=new THREE.Vector3(0,0,-1).transformDirection(head.matrixWorld);
      const first=new THREE.Raycaster(origin,direction).intersectObject(head,true)[0];
      assert.ok(first,`${actor.name} has no visible eye.`);
      let object=first.object;while(object&&object!==head&&!object.name.includes('inset eye'))object=object.parent;
      assert.ok(object?.name.includes('inset eye'),`${actor.name}: hair or skin covers the eye.`);
      const local=head.worldToLocal(first.point.clone());
      assert.ok(local.z<.104,'The eye should sit in its socket, not protrude through the head silhouette.');
    }
  }
  world.dispose();
});

test('root-provided plate position is used for server hand targets',()=>{
  const world=createCafeWorld(),sim=new MorningSimulation();sim.launch();
  for(let i=0;i<10000&&activeServiceState(sim.state)?.phase.id!=='server_walk';i++)sim.update(.05);
  assert.equal(activeServiceState(sim.state)?.phase.id,'server_walk');
  const pose=sampleServerPose(sim.state),actualPlate=pose.plate.clone().add(new THREE.Vector3(.005,-.006,.004));
  const result=world.update(sim.state,.02,{platePosition:new THREE.Vector3(...CAFE.plate),servicePlatePosition:actualPlate,serverCarrying:true});
  assert.ok(result.serverHandError<.002);world.dispose();
});

test('an order expiring before the customer can sit does not teleport that customer to a chair',()=>{
  const sim=new MorningSimulation({deadlineScale:.001});sim.launch();let previous=sampleGuestPose(sim.state,0).position;
  while(!sim.state.orders[0].outcome){sim.update(.01);const current=sampleGuestPose(sim.state,0).position;assert.ok(current.distanceTo(previous)<.12);previous=current;}
  const expired=sampleGuestPose(sim.state,0);assert.ok(expired.position.distanceTo(new THREE.Vector3(...CAFE.order))<.1);near(expired.sit,0);
});

test('plate anchors place its real bottom directly on the board, pass and table',()=>{
  near(CAFE.plate[1]+CAFE.surfaces.plateBottomOffset,CAFE.surfaces.board);
  near(CAFE.pass[1]+CAFE.surfaces.plateBottomOffset,CAFE.surfaces.counter);
  for(let i=0;i<3;i++)near(plateAtTable(i).y+CAFE.surfaces.plateBottomOffset,CAFE.surfaces.table);
});

test('the single server follows its service job while the next guest orders and walks to a seat',()=>{
  for(const config of [{},{pathBlocked:true},{difficulty:'calm'},{difficulty:'rush'}]){
    const sim=new MorningSimulation(config);sim.launch();let minDistance=Infinity,overlapFrames=0;
    while(sim.state.status!=='complete'){
      sim.update(.04);const service=activeServiceState(sim.state),server=sampleServerPose(sim.state);
      if(service){
        const direct=sampleServerPose(service);
        assert.equal(server.orderId,service.currentOrder.id);
        assert.ok(server.position.distanceTo(direct.position)<1e-10,'A service view must not be adapted to the new chef order.');
        if(service.index<sim.state.index)overlapFrames++;
      }
      for(let i=0;i<sim.state.orders.length;i++){
        const guest=sampleGuestPose(sim.state,i);if(guest.visible===false)continue;
        minDistance=Math.min(minDistance,server.position.distanceTo(guest.position));
      }
    }
    assert.ok(overlapFrames>300,'The chef and one server genuinely work concurrently.');
    assert.ok(minDistance>.60,`Guest and server need body clearance, not just furniture clearance: ${minDistance}m`);
    assert.equal(sampleServerPose(sim.state).orderId,null);
    assert.ok(sampleServerPose(sim.state).position.distanceTo(new THREE.Vector3(...CAFE.serverIdle))<1e-10);
  }
});

test('an expired guest clears the entrance before the next arrival, including seated departures',()=>{
  const distances=routeMetrics();
  for(const config of [{deadlineScale:.001},{deadlineScale:.05},{deadlineScale:.2}]){
    const sim=new MorningSimulation(config);sim.launch();let minDistance=Infinity;
    while(sim.state.status!=='complete'){
      sim.update(.025);const guests=sim.state.orders.map((_,i)=>sampleGuestPose(sim.state,i));
      for(let i=0;i<guests.length;i++)for(let j=i+1;j<guests.length;j++){
        if(guests[i].visible===false||guests[j].visible===false)continue;
        minDistance=Math.min(minDistance,guests[i].position.distanceTo(guests[j].position));
      }
    }
    assert.ok(minDistance>.60,`An expired guest crossed an arriving guest: ${minDistance}m`);
    for(const order of sim.state.orders){
      const longestExit=1.8+(distances.seating[order.index]+distances.arrival[order.index])/1.05+.2;
      assert.ok(order.customerClearAt-order.expiredAt>=longestExit,'Failure recovery must cover a fully seated departure.');
    }
  }
});

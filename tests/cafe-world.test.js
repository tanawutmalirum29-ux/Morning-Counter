import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MorningSimulation } from '../src/simulation.js';
import { CAFE,createCafeWorld,plateAtTable,routeClearance,routeMetrics,sampleGuestPose,sampleRoute,sampleServerPose } from '../src/cafe-world.js';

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

test('one shared server path keeps both actual palms under the plate throughout all three deliveries',()=>{
  const world=createCafeWorld(),sim=new MorningSimulation({seed:29});sim.launch();let frames=0,supported=0,maxError=0,cupError=0;
  const cups=world.mugs.map(m=>m.uuid);
  while(sim.state.status!=='complete'&&frames++<20000){
    sim.update(.04);const checked=world.update(sim.state,.04);maxError=Math.max(maxError,checked.serverHandError);cupError=Math.max(cupError,checked.cupHandError);
    if(['server_pickup','server_walk','customer_receive'].includes(sim.state.phase.id))supported++;
  }
  assert.equal(sim.state.status,'complete');assert.equal(sim.state.orders.filter(o=>o.deliveredAt!==null).length,3);
  assert.ok(supported>500);assert.ok(maxError<.002,`Plate lost palm support by ${maxError} metres`);
  assert.ok(cupError<.002,`Coffee cup lost hand contact by ${cupError} metres`);
  assert.deepEqual(world.mugs.map(m=>m.uuid),cups,'Coffee cups must move as the same physical objects.');world.dispose();
});

test('root-provided plate position is used for server hand targets',()=>{
  const world=createCafeWorld(),sim=new MorningSimulation();sim.launch();
  for(let i=0;i<10000&&sim.state.phase.id!=='server_walk';i++)sim.update(.05);
  const pose=sampleServerPose(sim.state),actualPlate=pose.plate.clone().add(new THREE.Vector3(.005,-.006,.004));
  const result=world.update(sim.state,.02,{platePosition:actualPlate,serverCarrying:true});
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

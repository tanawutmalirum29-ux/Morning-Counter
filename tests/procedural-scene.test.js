import test from 'node:test';
import assert from 'node:assert/strict';
import { createKitchenStage, computePlatePose, KitchenScene } from '../src/scene.js';
import { CAFE, plateAtTable, sampleServerPose } from '../src/cafe-world.js';
import { MorningSimulation, serviceStateForOrder } from '../src/simulation.js';

function headlessCanvasEnvironment(t) {
  const previousDocument = globalThis.document, previousFetch = globalThis.fetch;
  const labels = [], network = [];
  globalThis.document = {
    createElement(tag) {
      assert.equal(tag, 'canvas', 'Procedural materials only need local Canvas textures');
      const context = new Proxy({
        fillText(value) { labels.push(String(value)); },
        measureText(value) { return { width: String(value).length * 10 }; },
        createImageData(width, height) { return { data: new Uint8ClampedArray(width * height * 4), width, height }; },
        createLinearGradient() { return { addColorStop() {} }; },
        createRadialGradient() { return { addColorStop() {} }; },
      }, { get(target, key) { return key in target ? target[key] : () => {}; } });
      return { width: 1, height: 1, getContext: () => context };
    },
  };
  globalThis.fetch = async url => { network.push(url); throw new Error('A procedural model must not download an asset'); };
  t.after(() => {
    if (previousDocument === undefined) delete globalThis.document; else globalThis.document = previousDocument;
    globalThis.fetch = previousFetch;
  });
  return { labels, network };
}

function dispose(stage) {
  stage.kitchen.dispose(); stage.world.dispose();
}

test('the v2 stage builds locally with shared support anchors and two weighted hand rigs', t => {
  const environment = headlessCanvasEnvironment(t), stage = createKitchenStage();
  t.after(() => dispose(stage));
  const simulation = new MorningSimulation();
  stage.update(simulation.state, 1, { snap: true });
  for (const name of ['pan', 'grill', 'plate', 'pass']) {
    assert.deepEqual(stage.kitchen.anchors[name].toArray(), CAFE[name], `${name} uses one shared contact position`);
  }
  assert.equal(stage.kitchen.objects.plates.length, 3);
  assert.equal(stage.kitchen.objects.egg.visible, false, 'The ready pan is empty');
  assert.equal(stage.kitchen.objects.wholeEgg.visible, true, 'The real raw egg starts in its bowl');
  const hands = [];
  stage.kitchen.group.traverse(object => { if (object.isSkinnedMesh) hands.push(object); });
  assert.equal(hands.length, 2);
  for (const hand of hands) {
    const weights = hand.geometry.getAttribute('skinWeight'), indices = hand.geometry.getAttribute('skinIndex');
    assert.equal(weights.count, hand.geometry.getAttribute('position').count);
    assert.equal(weights.itemSize, 4);
    assert.ok(hand.skeleton.bones.some(bone => bone.name === 'wrist'));
    assert.ok(hand.skeleton.bones.some(bone => bone.name === 'thumb-opposition'));
    assert.equal(hand.skeleton.bones.filter(bone => bone.name.startsWith('finger-')).length, 12);
    for (let vertex = 0; vertex < weights.count; vertex++) {
      let total = 0;
      for (let influence = 0; influence < 4; influence++) {
        const weight = weights.array[vertex * 4 + influence]; total += weight;
        assert.ok(weight >= 0 && weight <= 1);
        if (weight > 0) assert.ok(indices.array[vertex * 4 + influence] < hand.skeleton.bones.length);
      }
      assert.ok(Math.abs(total - 1) < 1e-5, 'Every hand vertex has normalized skin weights');
    }
  }
  for (const [width, height] of [[720, 1280], [1280, 720], [900, 900]]) {
    stage.resize(width, height); stage.update(simulation.state, 1, { snap: true });
    assert.ok(stage.camera.projectionMatrix.elements.every(Number.isFinite));
  }
  assert.deepEqual(environment.network, []);
  assert.equal(environment.labels.some(value => /[\u0e00-\u0e7f]/.test(value)), false, 'Physical signs and tickets use English');
});

test('the same pantry objects, utensils and three plates survive a complete rendered shift', t => {
  const environment = headlessCanvasEnvironment(t), stage = createKitchenStage();
  t.after(() => dispose(stage));
  const initialNodes = new Set(); stage.scene.traverse(object => initialNodes.add(object.uuid));
  const identities = new Map(), deliveries = [], held = new Set();
  let simulation, frames = 0;
  const inspect = () => {
    stage.update(simulation.state, 1 / 60, { snap: true }); frames++;
    for (const item of stage.kitchen.diagnostics().items) {
      if (!identities.has(item.id)) identities.set(item.id, item.uuid);
      assert.equal(item.uuid, identities.get(item.id), `${item.id} was replaced instead of moved`);
      assert.ok(item.position.every(Number.isFinite), `${item.id} has a finite transform`);
      if (item.owner === 'chef') held.add(item.id);
    }
  };
  simulation = new MorningSimulation({ gripBlocked: true, pathBlocked: true }, event => {
    inspect();
    if (event.type === 'order_delivered') {
      const index = simulation.state.orders.findIndex(order=>order.id===event.orderId), plate = stage.kitchen.objects.plates[index];
      assert.equal(plate.uuid, identities.get(`plate-${index}`));
      assert.ok(plate.position.distanceTo(stage.world.plateAtTable(index)) < 1e-7, 'The original plate reaches its assigned table');
      deliveries.push(plate.uuid);
    }
  });
  inspect(); simulation.launch(); simulation.update(999); inspect();
  assert.equal(simulation.state.status, 'complete');
  assert.deepEqual(simulation.state.diagnostics.callbackErrors, []);
  assert.ok(frames > 100);
  assert.equal(new Set(deliveries).size, 3);
  for (const name of ['oil', 'salt', 'pepper', 'turner', 'knife', 'tongs']) {
    assert.ok(held.has(name), `${name} actually leaves the counter during the shift`);
    assert.equal(stage.kitchen.objects[name].userData.owner, 'counter', `${name} returns to its home`);
  }
  for (let index = 0; index < 3; index++) {
    const plate = stage.kitchen.objects.plates[index];
    assert.ok(plate.visible && plate.position.distanceTo(stage.world.plateAtTable(index)) < 1e-7);
  }
  const finalNodes = new Set(); stage.scene.traverse(object => finalNodes.add(object.uuid));
  assert.deepEqual(finalNodes, initialNodes, 'Animation reuses the existing scene graph');
  assert.deepEqual(environment.network, []);
  assert.equal(environment.labels.some(value => /[\u0e00-\u0e7f]/.test(value)), false);
});

test('the camera holds ready and paused poses, and restart restores the empty stocked counter', t => {
  headlessCanvasEnvironment(t);
  const stage = createKitchenStage(), simulation = new MorningSimulation();
  t.after(() => dispose(stage));
  const frame = dt => {
    const view = stage.update(simulation.state, dt);
    return [...stage.camera.position.toArray(), ...stage.camera.quaternion.toArray(), stage.camera.fov, ...view.cameraTarget.toArray()];
  };
  const initial = frame(1 / 60);
  for (const dt of [.001, .1, 5]) assert.deepEqual(frame(dt), initial, 'An idle game does not drift its camera');
  simulation.launch();
  for (let i = 0; i < 500 && !(simulation.state.phase.id === 'oil_pan' && simulation.state.phase.progress > .5); i++) {
    simulation.update(.1); frame(.1);
  }
  assert.equal(simulation.state.phase.id, 'oil_pan');
  const panInFrame = stage.kitchen.anchors.pan.clone().project(stage.camera);
  assert.ok(Math.abs(panInFrame.x) < .9 && Math.abs(panInFrame.y) < .9 && Math.abs(panInFrame.z) < 1, 'The active pan remains in the camera frustum');
  simulation.pause();
  const paused = frame(.1);
  for (const dt of [.001, .1, 5]) { simulation.update(dt); assert.deepEqual(frame(dt), paused, 'Pause also freezes the camera'); }
  simulation.launch(); simulation.update(999); frame(1);
  simulation.reset(); assert.deepEqual(frame(1), initial);
  assert.equal(stage.kitchen.objects.egg.visible, false);
  assert.equal(stage.desk.ticket.visible, false);
  assert.deepEqual(stage.kitchen.diagnostics().stock, { bread: 4, butter: 3, egg: 1, basil: 3 });
  for (const hand of [stage.kitchen.objects.leftHand, stage.kitchen.objects.rightHand]) {
    let visible = true;
    for (let object = hand; object; object = object.parent) visible &&= object.visible;
    assert.equal(visible, false, 'No cooking hands remain visible after preparing a new take');
  }
});

test('the chef camera is independent of a moving server during the next order', t => {
  headlessCanvasEnvironment(t);
  const stage=createKitchenStage(),simulation=new MorningSimulation();t.after(()=>dispose(stage));
  simulation.launch();
  for(let i=0;i<10000&&!(simulation.state.index===1&&simulation.state.phase.id==='accept_order'&&simulation.state.service?.phase.id==='server_walk');i++)simulation.update(.02);
  assert.equal(simulation.state.index,1);assert.equal(simulation.state.service.phase.id,'server_walk');
  const first=structuredClone(simulation.state),last=structuredClone(simulation.state);
  first.service.phase.progress=.1;first.service.phase.elapsed=first.service.phase.duration*.1;
  last.service.phase.progress=.9;last.service.phase.elapsed=last.service.phase.duration*.9;
  const cameraAt=state=>{const pose=stage.update(state,0,{snap:true});return[...stage.camera.position.toArray(),...pose.cameraTarget.toArray(),stage.camera.fov];};
  const firstCamera=cameraAt(first),firstServer=stage.world.serverPose(first).position;
  const lastCamera=cameraAt(last),lastServer=stage.world.serverPose(last).position;
  assert.ok(firstServer.distanceTo(lastServer)>.5,'The server actually walks across the café');
  assert.deepEqual(firstCamera,lastCamera,'Changing only the server cannot pan, zoom or retarget the chef camera');
  assert.ok(stage.desk.ticket.visible,'The next guest can hand over a real ticket during service');
});

test('startup warms hidden food and hand geometry then restores the untouched ready scene', async t => {
  headlessCanvasEnvironment(t);
  const stage=createKitchenStage(),simulation=new MorningSimulation();t.after(()=>dispose(stage));
  stage.update(simulation.state,0,{snap:true});
  const before=new Map();stage.scene.traverse(object=>before.set(object.uuid,[object.visible,object.frustumCulled]));
  let compiled=false,warmed=0;
  const fixture={stage,scene:stage.scene,camera:stage.camera,loaded:false,renderer:{
    info:{programs:[{}]},
    async compileAsync(scene,camera){assert.equal(scene,stage.scene);assert.equal(camera,stage.camera);compiled=true;},
    render(scene){assert.ok(compiled);scene.traverse(object=>{assert.ok(object.visible);assert.equal(object.frustumCulled,false);if(object.isMesh)warmed++;});},
  }};
  await KitchenScene.prototype.load.call(fixture,simulation.state);
  assert.ok(fixture.loaded&&fixture.warmup.ready&&warmed>100);
  stage.scene.traverse(object=>assert.deepEqual([object.visible,object.frustumCulled],before.get(object.uuid),object.name));
  assert.equal(stage.kitchen.objects.egg.visible,false);assert.equal(simulation.state.time,0);
  fixture.renderer.render=()=>{throw new Error('GPU warmup interrupted');};
  await assert.rejects(KitchenScene.prototype.load.call(fixture,simulation.state),/GPU warmup interrupted/);
  stage.scene.traverse(object=>assert.deepEqual([object.visible,object.frustumCulled],before.get(object.uuid),object.name));
});

test('expired-order tickets clear at the cleanup contact while the guest still leaves the café', t => {
  headlessCanvasEnvironment(t);
  const stage=createKitchenStage(),simulation=new MorningSimulation({deadlineScale:.001});t.after(()=>dispose(stage));
  simulation.launch();
  for(let i=0;i<5000&&!(simulation.state.phase.id==='cleanup'&&simulation.state.phase.elapsed>=2.21);i++)simulation.update(.01);
  assert.equal(simulation.state.phase.id,'cleanup');assert.ok(simulation.state.phase.progress<.6);
  stage.update(simulation.state,0,{snap:true});
  assert.equal(simulation.state.ticket.visible,false);assert.equal(stage.desk.ticket.visible,false,'A cleared physical ticket must not return during the long guest departure hold');
});

test('each original plate moves continuously across independent chef and service phase boundaries', () => {
  const simulation = new MorningSimulation({ gripBlocked: true, pathBlocked: true });
  const world = { serverPose: sampleServerPose, plateAtTable }, epsilon = 1e-6, transitions = new Set();
  const poses=()=>simulation.state.orders.map((order,index)=>{
    const view=serviceStateForOrder(simulation.state,index)||(index===simulation.state.index?simulation.state:null);
    return view?{index,phase:view.phase.id,position:computePlatePose(view,world).position}:null;
  });
  simulation.launch();
  for (let guard = 0; guard < 250 && simulation.state.status !== 'complete'; guard++) {
    const state=simulation.state,chefRemaining=['wait_for_pass','waiting_service'].includes(state.phase.id)?Infinity:state.phase.duration-state.phase.elapsed;
    const remaining = Math.min(chefRemaining,state.service?state.service.phase.duration-state.service.phase.elapsed:Infinity);
    simulation.update(Math.max(epsilon, remaining - epsilon));
    const before=poses();
    simulation.update(epsilon * 2);
    const after=poses();
    before.forEach((previous,index)=>{
      const next=after[index];if(!previous||!next)return;
      transitions.add(`${previous.phase}/${next.phase}`);
      assert.ok(previous.position.distanceTo(next.position)<.001,`Plate ${index}: ${previous.phase} → ${next.phase} moved by ${previous.position.distanceTo(next.position)} metres`);
    });
  }
  assert.equal(simulation.state.status, 'complete');
  for (const pair of ['lift_plate/serve_plate', 'server_pickup/server_reroute', 'server_reroute/server_walk', 'server_walk/customer_receive', 'customer_receive/server_return']) {
    assert.ok(transitions.has(pair), `Missing live boundary ${pair}`);
  }
});

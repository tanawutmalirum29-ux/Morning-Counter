import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createChefKitchen } from '../src/chef-kitchen.js';
import { MorningSimulation } from '../src/simulation.js';

function kitchenFixture(t) {
  const previous = globalThis.document;
  globalThis.document = { createElement() {
    const context = new Proxy({
      measureText: value => ({ width: String(value).length * 10 }),
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width, height }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
    return { width: 1, height: 1, getContext: () => context };
  } };
  const kitchen = createChefKitchen();
  t.after(() => { kitchen.dispose(); if (previous === undefined) delete globalThis.document; else globalThis.document = previous; });
  return kitchen;
}

function advanceUntil(simulation, predicate) {
  for (let i = 0; i < 20000 && !predicate(simulation.state); i++) {
    assert.notEqual(simulation.state.status, 'complete', 'Expected pose must occur during the shift');
    simulation.update(.02);
  }
  assert.ok(predicate(simulation.state));
}

function eggSampler(kitchen) {
  const simulation = new MorningSimulation({ seed: 29 }); simulation.launch();
  advanceUntil(simulation, s => s.phase.id === 'crack_egg');
  const state = simulation.state;
  return progress => {
    state.phase.progress = progress; state.phase.elapsed = progress * state.phase.duration;
    state.food.eggLocation = progress >= .62 ? 'pan' : 'none';
    kitchen.update(state, 1 / 60, { cameraPosition: [-.29, 1.55, .68], cameraTarget: [-.35, 1.025, -.14] });
    return state;
  };
}

const snapshot = object => ({ position: object.position.clone(), quaternion: object.quaternion.clone(), scale: object.scale.clone(), visible: object.visible });

test('egg pickup, rim tap, split, contact and shell release have continuous wrist and object transforms', t => {
  const kitchen = kitchenFixture(t), sample = eggSampler(kitchen), { leftHand, rightHand, egg, wholeEgg, shells } = kitchen.objects;
  const objects = [leftHand, rightHand, egg, wholeEgg, ...shells], ids = objects.map(object => object.uuid);
  for (const boundary of [.17, .25, .32, .38, .41, .54, .57, .62, .68, .75, .86]) {
    sample(boundary - 1e-6); const before = objects.map(snapshot);
    sample(boundary + 1e-6);
    objects.forEach((object, i) => {
      if (!before[i].visible || !object.visible) return;
      assert.ok(before[i].position.distanceTo(object.position) < .0001, `${object.name} position jumps at ${boundary}`);
      assert.ok(before[i].quaternion.angleTo(object.quaternion) < .0001, `${object.name} turns suddenly at ${boundary}`);
      assert.ok(before[i].scale.distanceTo(object.scale) < .0001, `${object.name} changes size suddenly at ${boundary}`);
    });
  }
  assert.deepEqual(objects.map(object => object.uuid), ids, 'Cooking retains the same physical objects');

  sample(.38 - 1e-7);
  const shellBottom = wholeEgg.position.y - .023 * 1.3, rimHeight = kitchen.anchors.pan.y + .030;
  assert.ok(Math.abs(shellBottom - rimHeight) < .001, 'The shell actually touches the pan rim when cracked');
  const intact = new THREE.Box3().setFromObject(wholeEgg);
  sample(.38);
  const split = new THREE.Box3().setFromObject(shells[0]).union(new THREE.Box3().setFromObject(shells[1]));
  assert.ok(intact.min.distanceTo(split.min) < .001 && intact.max.distanceTo(split.max) < .001, 'The two shell halves start as the intact egg, without a sudden gap');

  sample(.45);
  const grips = shells.map((shell, i) => {
    const hand = i ? rightHand : leftHand;
    return hand.position.clone().sub(shell.position).applyQuaternion(shell.quaternion.clone().invert());
  });
  for (const progress of [.50, .58, .68, .77, .85]) {
    sample(progress);
    shells.forEach((shell, i) => {
      const hand = i ? rightHand : leftHand;
      const relative = hand.position.clone().sub(shell.position).applyQuaternion(shell.quaternion.clone().invert());
      assert.ok(relative.distanceTo(grips[i]) < 1e-8, 'Each hand stays attached to its real shell through opening and disposal');
    });
  }
});

test('the egg accelerates into the pan and spreads on its surface without a scale pop or hover', t => {
  const kitchen = kitchenFixture(t), sample = eggSampler(kitchen), { egg, rightHand, leftHand } = kitchen.objects;
  sample(.575); const firstHeight = egg.position.y;
  sample(.590); const secondHeight = egg.position.y;
  sample(.605); const thirdHeight = egg.position.y;
  assert.ok(firstHeight > secondHeight && secondHeight > thirdHeight);
  assert.ok(secondHeight - thirdHeight > firstHeight - secondHeight, 'The falling egg gains speed');
  for (const progress of [.62, .66, .70, .75, .99]) {
    sample(progress);
    const whiteBottom = egg.position.y + .0015 * egg.scale.y;
    assert.ok(Math.abs(whiteBottom - (kitchen.anchors.pan.y - .003)) < 1e-8, 'Spreading albumen stays supported by the cooking surface');
  }
  let previous = null;
  for (let frame = 0; frame <= 264; frame++) {
    sample(frame / 264);
    const hands = [leftHand.position.clone(), rightHand.position.clone()];
    if (previous) hands.forEach((position, i) => assert.ok(position.distanceTo(previous[i]) < .045, `Hand ${i} moves ${(position.distanceTo(previous[i]) * 100).toFixed(2)} cm at frame ${frame}`));
    previous = hands;
  }
});

test('forward-facing chef hands have opposing inner thumbs and gradual thumb closure', t => {
  const kitchen = kitchenFixture(t), sample = eggSampler(kitchen);
  sample(.38);
  for (const [hand, side] of [[kitchen.objects.leftHand, -1], [kitchen.objects.rightHand, 1]]) {
    const thumb = hand.userData.skeleton.bones.find(bone => bone.name === 'thumb-opposition');
    const relative = thumb.getWorldPosition(new THREE.Vector3()).sub(hand.position);
    assert.ok(relative.x * side < 0, 'Thumbs face the egg between the hands');
  }
  const right = kitchen.objects.rightHand, thumb = right.userData.skeleton.bones.find(bone => bone.name === 'thumb-opposition');
  sample(.001); const open = thumb.rotation.x;
  sample(.085); const half = thumb.rotation.x;
  sample(.169); const closed = thumb.rotation.x;
  assert.ok(open < half && half < closed, 'The thumb closes with the reach instead of snapping into a grip');
});

test('raw or paused eggs do not upload unchanged vertex colors every render frame', t => {
  const kitchen = kitchenFixture(t), sample = eggSampler(kitchen), white = kitchen.objects.egg.getObjectByName('Continuous egg white');
  sample(.2); const initialVersion = white.geometry.attributes.color.version;
  for (const progress of [.21, .30, .40, .58, .62, .80]) sample(progress);
  assert.equal(white.geometry.attributes.color.version, initialVersion, 'Raw egg animation changes transforms without redundant color uploads');
  const state = sample(.9);
  for (const doneness of [.05, .15, .30]) { state.food.eggDoneness = doneness; kitchen.update(state); }
  assert.equal(white.geometry.attributes.color.version, initialVersion, 'Coagulating opacity does not rewrite unchanged edge colors');
  state.food.eggDoneness = .7; kitchen.update(state);
  const cookedVersion = white.geometry.attributes.color.version;
  assert.ok(cookedVersion > initialVersion);
  state.status = 'paused';
  for (let frame = 0; frame < 120; frame++) kitchen.update(state);
  assert.equal(white.geometry.attributes.color.version, cookedVersion, 'Paused cooked food has no recurring color-buffer upload');
});

test('previous meals move with their service plate while the next order is cooking', t => {
  const kitchen = kitchenFixture(t), simulation = new MorningSimulation({ seed: 29 }); simulation.launch();
  advanceUntil(simulation, s => s.index === 1);
  assert.equal(simulation.state.orders[0].deliveredAt, null, 'The first dish is still being served when the next order starts');
  const positions = [[1.1, 1.03, -1.2], [.48, .977, .02], [1.79, .952, .07]].map(position => ({ position: new THREE.Vector3(...position), serverCarrying: true }));
  kitchen.update(simulation.state, 1 / 60, { platePoses: positions });
  const outgoing = [kitchen.objects.plates[0], kitchen.objects.breads[0], kitchen.objects.egg];
  const before = outgoing.map(snapshot), ids = outgoing.map(object => object.uuid), delta = new THREE.Vector3(.12, .04, -.18);
  assert.ok(outgoing.every(object => object.visible), 'The outgoing plate and food remain visible before table delivery');
  positions[0].position.add(delta); kitchen.update(simulation.state, 1 / 60, { platePoses: positions });
  outgoing.forEach((object, i) => {
    assert.ok(object.position.clone().sub(before[i].position).distanceTo(delta) < 1e-8, 'Food follows every movement of its carrier plate');
    assert.equal(object.uuid, ids[i]);
  });

  advanceUntil(simulation, s => s.index === 2);
  assert.equal(simulation.state.orders[1].deliveredAt, null);
  kitchen.update(simulation.state, 1 / 60, { platePoses: positions });
  const halves = kitchen.movableGroup.children.filter(object => object.name === 'Cut grilled-cheese half');
  assert.equal(halves.length, 2); assert.ok(halves.every(object => object.visible));
  const halvesBefore = halves.map(snapshot);
  positions[1].position.add(delta); kitchen.update(simulation.state, 1 / 60, { platePoses: positions });
  halves.forEach((half, i) => assert.ok(half.position.clone().sub(halvesBefore[i].position).distanceTo(delta) < 1e-8, 'Cut sandwich halves also remain with their outgoing plate'));
});

test('seasoning instance colors exist before warmup and upload only when switching ingredient', t => {
  const kitchen = kitchenFixture(t), grains = kitchen.group.getObjectByName('Falling salt and pepper');
  assert.ok(grains.instanceColor, 'Startup sees the instanced-color shader variant before the first salt action');
  assert.equal(grains.instanceColor.count, grains.count);
  const colors = grains.instanceColor, initialVersion = colors.version, color = new THREE.Color();
  grains.getColorAt(0, color);
  const salt = new THREE.Color('#ece4cb');
  assert.ok(Math.abs(color.r - salt.r) + Math.abs(color.g - salt.g) + Math.abs(color.b - salt.b) < 1e-7);
  const simulation = new MorningSimulation({ seed: 29 }); simulation.launch();
  const state = simulation.state;
  state.phase = { id: 'garnish', progress: .28, elapsed: 1.736, duration: 6.2 };
  for (let frame = 0; frame < 60; frame++) { state.time += 1 / 60; kitchen.update(state); }
  assert.equal(grains.instanceColor, colors, 'The prewarmed color attribute is retained');
  assert.equal(colors.version, initialVersion, 'The first and subsequent salt frames reuse their initialized colors');

  state.phase.progress = .48; kitchen.update(state);
  assert.equal(colors.version, initialVersion + 1, 'Switching to pepper uploads its color exactly once');
  grains.getColorAt(0, color);
  const pepper = new THREE.Color('#4a3825');
  assert.ok(Math.abs(color.r - pepper.r) + Math.abs(color.g - pepper.g) + Math.abs(color.b - pepper.b) < 1e-7);
  state.status = 'paused';
  for (let frame = 0; frame < 120; frame++) kitchen.update(state);
  assert.equal(colors.version, initialVersion + 1, 'Paused seasoning does not upload unchanged colors');

  state.status = 'running'; state.phase.progress = .28; kitchen.update(state);
  assert.equal(colors.version, initialVersion + 2, 'The next salt action performs one necessary color change');
  for (let frame = 0; frame < 30; frame++) kitchen.update(state);
  assert.equal(colors.version, initialVersion + 2);
});

test('expired dishes finish physical cleanup before customer exit and stay discarded during delayed service', t => {
  const kitchen = kitchenFixture(t), simulation = new MorningSimulation({ seed: 29, serviceDurationScale: 12 }); simulation.launch();
  advanceUntil(simulation, s => s.index === 2 && s.phase.id === 'cleanup' && s.currentOrder.outcome === 'expired');
  const state = simulation.state;
  assert.ok(state.phase.duration > 9, 'The final customer has a long exit clearance');
  assert.equal(state.food.tomatoPlated, true);
  const dish = [kitchen.objects.plates[2], kitchen.objects.breads[3], ...kitchen.objects.slices, ...kitchen.objects.basil];
  kitchen.update(state); const originalIds = dish.map(object => object.uuid), before = dish.map(snapshot);
  assert.ok(dish.every(object => object.visible), 'The fully assembled expired dish starts physical cleanup intact');

  simulation.update(.9 - state.phase.elapsed); kitchen.update(state);
  const displacement = dish[0].position.clone().sub(before[0].position);
  assert.ok(displacement.length() > .1, 'The dish starts moving before the longer customer exit is finished');
  dish.forEach((object, i) => assert.ok(object.position.clone().sub(before[i].position).distanceTo(displacement) < 1e-8, 'All plated toppings stay attached during disposal'));
  const physicalPose = dish[0].position.clone();
  for (const duration of [9.6, 10.9, 13.3]) {
    kitchen.update({ ...state, phase: { ...state.phase, duration, elapsed: .9, progress: .9 / duration } });
    assert.ok(dish[0].position.distanceTo(physicalPose) < 1e-8, 'Customer exit duration cannot stretch the 2.2-second physical cleanup');
  }

  simulation.update(2.2 - state.phase.elapsed); kitchen.update(state);
  assert.equal(state.phase.id, 'cleanup', 'The customer is still exiting after physical cleanup');
  assert.ok(dish.every(object => !object.visible), 'The plate, toast, tomato slices and picked basil are all discarded');
  assert.ok(kitchen.objects.plates[0].visible && kitchen.objects.plates[1].visible, 'Other orders retain their original plates');
  assert.equal(kitchen.objects.egg.visible, true, 'The earlier successful dish remains intact');

  advanceUntil(simulation, s => s.phase.id === 'waiting_service'); kitchen.update(state);
  assert.equal(state.phase.progress, 0);
  assert.ok(dish.every(object => !object.visible), 'A phase-progress reset cannot resurrect the discarded dish');
  simulation.pause(); kitchen.update(state);
  assert.ok(dish.every(object => !object.visible));
  simulation.launch(); simulation.update(999); kitchen.update(state);
  assert.equal(state.status, 'complete');
  assert.ok(dish.every(object => !object.visible), 'Discarded food also stays hidden through closing');
  assert.deepEqual(dish.map(object => object.uuid), originalIds, 'Cleanup retains the same objects instead of replacing them');
});

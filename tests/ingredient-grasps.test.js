import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createKitchenStage } from '../src/scene.js';
import { MorningSimulation } from '../src/simulation.js';

function canvasEnvironment(t) {
  const previous = globalThis.document;
  globalThis.document = { createElement() {
    const context = new Proxy({
      measureText: value => ({ width: String(value).length * 10 }),
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width, height }),
      createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} });
    return { width: 1, height: 1, getContext: () => context };
  } };
  t.after(() => { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; });
}

function renderSamples(hand) {
  const result = [];
  hand.traverse(mesh => {
    if (!mesh.isMesh) return;
    const a = mesh.geometry.attributes, seen = new Set(), vertices = [];
    for (let i = 0; i < a.position.count; i++) {
      const key = [a.position.getX(i), a.position.getY(i), a.position.getZ(i), a.skinIndex?.getX(i), a.skinIndex?.getY(i), a.skinWeight?.getX(i)].join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      const bone = a.skinIndex ? hand.userData.skeleton.bones[a.skinIndex.getX(i)].name : mesh.parent.name;
      vertices.push({ index: i, digit: bone.startsWith('finger-0') ? 'index' : bone.startsWith('thumb') ? 'thumb' : 'other' });
    }
    result.push({ mesh, vertices });
  });
  return result;
}

function roundedDistance(point, width, height, depth, radius, centerY = 0) {
  const x = Math.abs(point.x) - (width / 2 - radius), y = Math.abs(point.y - centerY) - (height / 2 - radius), z = Math.abs(point.z) - (depth / 2 - radius);
  return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - radius;
}

// The crust, crumb and underside are all separate rendered rounded boxes.
// Testing only the smaller crumb missed the old thumb cutting into the crust.
const breadDistance = point => Math.min(
  roundedDistance(point, .111, .021, .118, .009, .0105),
  roundedDistance(point, .094, .022, .102, .008, .011),
  roundedDistance(point, .092, .0006, .10, .0003, -.0002),
);

test('butter and every bread slice retain real pad contact through clear approaches, carries and releases', t => {
  canvasEnvironment(t);
  const stage = createKitchenStage(), kitchen = stage.kitchen, simulation = new MorningSimulation({ seed: 29 });
  t.after(() => { kitchen.dispose(); stage.world.dispose(); });
  const hand = kitchen.objects.rightHand, samples = renderSamples(hand), point = new THREE.Vector3(), local = new THREE.Vector3();
  const support = (center, size, radius) => ({ center, size, radius });
  const dish = kitchen.anchors.butter, basket = kitchen.anchors.bread;
  const dishSupports = [support(dish.clone().setY(.957), [.15, .014, .10], .007), support(dish.clone().setY(.965), [.137, .006, .088], .003)];
  const basketSupports = [
    support(basket.clone().setY(.959), [.225, .018, .16], .009),
    support(basket.clone().setY(.975), [.208, .004, .145], .002),
    // Include the protruding woven ribs conservatively across each rail.
    support(basket.clone().setY(.967).add(new THREE.Vector3(0, 0, .077)), [.225, .024, .011], .002),
    support(basket.clone().setY(.979).add(new THREE.Vector3(0, 0, -.077)), [.225, .048, .011], .002),
  ];
  const visited = new Set(), heldSlices = new Set();
  let worstIngredient = { depth: 0 }, worstSupport = { depth: 0 }, worstGap = { distance: 0 }, frames = 0, heldFrames = 0, tick = 0;
  const dt = 1 / 60;
  stage.update(simulation.state, dt, { snap: true }); simulation.launch();
  while (simulation.state.status !== 'complete' && simulation.state.time < 400) {
    simulation.update(dt); stage.update(simulation.state, dt); tick++;
    const state = simulation.state, phase = state.phase.id, progress = state.phase.progress;
    // Keep the real 60 Hz body history and inspect skin/nails at 30 Hz.
    if (tick % 2 || !['butter_pan', 'toast_down', 'assemble_cheese'].includes(phase)) continue;
    visited.add(`${phase}:${state.index}`); frames++;
    const butter = phase === 'butter_pan';
    const items = (butter ? kitchen.objects.butter : kitchen.objects.breads).map((object, index) => ({ object, index, inverse: object.matrixWorld.clone().invert(), contacts: { index: Infinity, thumb: Infinity } }));
    const supports = butter ? dishSupports : phase === 'toast_down' ? basketSupports : [];
    for (const { mesh, vertices } of samples) for (const { index, digit } of vertices) {
      mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld);
      // Include all remaining stock, even before ownership begins and after
      // release. Filtering to the held piece hid the low basket entry bug.
      for (const item of items) {
        if (!item.object.visible || point.distanceToSquared(item.object.position) > .04) continue;
        local.copy(point).applyMatrix4(item.inverse);
        const distance = butter ? roundedDistance(local, .026, .018, .025, .004) : breadDistance(local);
        if (-distance > worstIngredient.depth) worstIngredient = { phase, order: state.index, progress, item: item.index, digit, depth: -distance };
        if (digit !== 'other') item.contacts[digit] = Math.min(item.contacts[digit], Math.abs(distance));
      }
      for (const shape of supports) {
        const distance = roundedDistance(local.copy(point).sub(shape.center), ...shape.size, shape.radius);
        if (-distance > worstSupport.depth) worstSupport = { phase, order: state.index, progress, digit, depth: -distance };
      }
    }
    const paired = state.currentOrder.menu === 'cheese';
    const held = butter ? progress >= .18 && progress <= .50 : phase === 'assemble_cheese' ? progress >= .18 && progress <= .78 : paired ? (progress >= .12 && progress <= .34) || (progress >= .56 && progress <= .78) : progress >= .16 && progress <= .60;
    if (!held) continue;
    const selected = butter ? state.index : phase === 'assemble_cheese' ? 2 : paired ? progress < .34 ? 1 : 2 : state.currentOrder.menu === 'egg' ? 0 : 3;
    const item = items[selected]; heldFrames++;
    if (!butter) heldSlices.add(selected);
    for (const digit of ['index', 'thumb']) if (item.contacts[digit] > worstGap.distance) worstGap = { phase, order: state.index, progress, digit, distance: item.contacts[digit] };
    const nail = hand.getObjectByName('Thumbnail · dorsal surface');
    const normal = new THREE.Vector3(0, 1, 0).transformDirection(nail.matrixWorld);
    const center = new THREE.Vector3(0, butter ? 0 : .011, 0).applyMatrix4(item.object.matrixWorld);
    assert.ok(normal.dot(center.sub(nail.getWorldPosition(new THREE.Vector3())).normalize()) < -.2, 'The thumb pulp carries the ingredient; its nail faces away');
  }
  assert.equal(visited.size, 7, 'All three butter actions, all three bread loads and sandwich assembly are included');
  assert.equal(heldSlices.size, 4, 'Both sandwich slices and the final low stock slice must be sampled');
  assert.ok(frames > 800 && heldFrames > 300, 'The check includes dense open-hand paths as well as loaded contact');
  assert.ok(worstIngredient.depth < .0007, `Skin enters an ingredient beyond soft pad contact: ${JSON.stringify(worstIngredient)}`);
  assert.ok(worstSupport.depth < .0003, `Skin enters the real pantry support: ${JSON.stringify(worstSupport)}`);
  assert.ok(worstGap.distance < .0008, `A loaded thumb/index floats away from its ingredient: ${JSON.stringify(worstGap)}`);
});

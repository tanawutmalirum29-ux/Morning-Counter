import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createKitchenStage } from '../src/scene.js';
import { createChefKitchen } from '../src/chef-kitchen.js';
import { MorningSimulation } from '../src/simulation.js';
import { sampleBasilBundle, BASIL_PLACEMENTS } from '../src/ingredient-motion.js';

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

// Deduplicate the real render vertices, retaining different skin weights. This
// samples deformed finger volumes, cuffs and sleeves rather than wrist points.
function meshSamples(root) {
  const meshes = [];
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const attributes = mesh.geometry.attributes, seen = new Set(), indices = [];
    for (let i = 0; i < attributes.position.count; i++) {
      const key = [attributes.position.getX(i), attributes.position.getY(i), attributes.position.getZ(i), attributes.skinIndex?.getX(i), attributes.skinIndex?.getY(i), attributes.skinWeight?.getX(i)].join(',');
      if (!seen.has(key)) { seen.add(key); indices.push(i); }
    }
    meshes.push({ mesh, indices });
  });
  return meshes;
}

function worktopIntrusion(point) {
  const { x, y, z } = point;
  if (x > -2.2 && x < 2.2 && z > -.65 && z < .35 && y < .9497) return { surface: 'counter', depth: .95 - y };
  if (x > .255 && x < .825 && z > -.28 && z < .10 && y < .9747 && y > .95) return { surface: 'board', depth: .975 - y };
  if (x > -1.19 && x < -.81 && z > -.305 && z < .005 && y < 1.0047 && y > .95) return { surface: 'grill', depth: 1.005 - y };
  // The hot pan is conservatively cleared up to the measured 30 mm rim.
  if (Math.hypot(x + .35, z + .12) < .144 && y < 1.035 && y > .95) return { surface: 'pan rim', depth: 1.035 - y };
  return null;
}

function profileValue(profile, x) {
  if (x < profile[0][0] || x > profile.at(-1)[0]) return null;
  for (let i = 1; i < profile.length; i++) if (x <= profile[i][0]) {
    const [a, from] = profile[i - 1], [b, to] = profile[i];
    return from + (to - from) * (x - a) / (b - a);
  }
  return profile.at(-1)[1];
}

function plateIntrusion(point) {
  const radius = Math.hypot(point.x, point.z);
  if (radius >= .129) return 0;
  const top = profileValue([[0, .004], [.074, .004], [.092, .006], [.116, .014], [.127, .016], [.129, .014]], radius);
  const bottom = profileValue([[0, .002], [.038, 0], [.040, -.002], [.095, 0], [.125, .010], [.129, .014]], radius);
  return Math.min(top - point.y, point.y - bottom, .129 - radius);
}

test('the live chef camera keeps full posed hands and fixed-length arms clear throughout a shift', t => {
  canvasEnvironment(t);
  const stage = createKitchenStage(), simulation = new MorningSimulation({ seed: 29 });
  t.after(() => { stage.kitchen.dispose(); stage.world.dispose(); });
  stage.update(simulation.state, .08, { snap: true }); simulation.launch();
  const arms = [stage.kitchen.objects.leftArm, stage.kitchen.objects.rightArm], samples = arms.map(meshSamples);
  const point = new THREE.Vector3(), plateLocal = new THREE.Vector3(), visited = new Set();
  let lastSample = '', poses = 0, worstContact = null, worstReach = null, worstPlate = null;
  while (simulation.state.status !== 'complete' && simulation.state.time < 400) {
    simulation.update(.08); stage.update(simulation.state, .08);
    const state = simulation.state, key = `${state.index}:${state.phase.id}:${Math.floor(state.phase.progress * 25)}`;
    assert.ok(stage.camera.position.toArray().every(Number.isFinite), 'The reachable camera remains finite');
    if (key === lastSample) continue;
    lastSample = key; poses++; visited.add(state.phase.id);
    const inversePlate = stage.kitchen.objects.plates[state.index].matrixWorld.clone().invert();
    arms.forEach((arm, handIndex) => {
      if (!arm.visible) return;
      const joints = arm.userData.joints;
      for (const [name, length] of [['Chef upper arm · 28 cm', .28], ['Chef forearm · 25 cm', .25]]) assert.ok(Math.abs(arm.getObjectByName(name).scale.y - length) < 1e-8, `${name} must not stretch at ${key}`);
      if (!worstReach || joints.reachDeficit > worstReach.depth) worstReach = { phase: key, handIndex, depth: joints.reachDeficit };
      for (const { mesh, indices } of samples[handIndex]) for (const i of indices) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        const contact = worktopIntrusion(point);
        if (contact && (!worstContact || contact.depth > worstContact.depth)) worstContact = { phase: key, handIndex, mesh: mesh.name, ...contact, point: point.toArray() };
        if (mesh.isSkinnedMesh && ['arrival', 'lift_plate', 'serve_plate'].includes(state.phase.id)) {
          const depth = plateIntrusion(plateLocal.copy(point).applyMatrix4(inversePlate));
          if (depth > .0007 && (!worstPlate || depth > worstPlate.depth)) worstPlate = { phase: key, handIndex, depth, point: plateLocal.toArray() };
        }
      }
    });
  }
  assert.equal(simulation.state.status, 'complete');
  for (const phase of ['butter_pan', 'oil_pan', 'crack_egg', 'toast_down', 'flip_toast', 'toast_plate', 'add_cheese', 'assemble_cheese', 'slice_tomato', 'assemble_tomato', 'garnish', 'lift_plate', 'serve_plate']) assert.ok(visited.has(phase), `${phase} must be physically sampled`);
  assert.ok(poses > 1000, 'The test covers approaches, contacts, travel and withdrawals');
  assert.equal(worstContact, null, `Actual posed skin/cloth intersects an appliance: ${JSON.stringify(worstContact)}`);
  assert.equal(worstPlate, null, `A finger enters the real plate profile: ${JSON.stringify(worstPlate)}`);
  assert.ok(worstReach.depth < .002, `A visible sleeve would detach from the camera shoulder: ${JSON.stringify(worstReach)}`);
});

test('bottle grips fit the real oil, salt and pepper profiles through their whole held motions', t => {
  canvasEnvironment(t); const kitchen = createChefKitchen(), simulation = new MorningSimulation(); simulation.launch();
  t.after(() => kitchen.dispose());
  const hand = meshSamples(kitchen.objects.rightHand), point = new THREE.Vector3();
  const profiles = {
    oil: [[.003, .035], [.010, .038], [.132, .038], [.164, .025], [.174, .012], [.214, .012]],
    salt: [[.001, .025], [.014, .029], [.077, .029], [.102, .023]],
    pepper: [[0, .025], [.007, .029], [.032, .026], [.061, .017], [.094, .020], [.115, .029], [.123, .025]],
  };
  let worst = { depth: 0 }, heldFrames = 0;
  for (const [phase, names] of [['oil_pan', ['oil']], ['garnish', ['salt', 'pepper']]]) {
    for (let frame = 0; frame <= 180; frame++) {
      const progress = frame / 180; simulation.state.phase = { id: phase, progress, elapsed: progress * 6.2, duration: 6.2 }; kitchen.update(simulation.state);
      for (const name of names) {
        const object = kitchen.objects[name]; if (object.userData.owner !== 'chef') continue;
        heldFrames++; const inverse = object.matrixWorld.clone().invert(), fingers = {}; let nearest = 1;
        for (const { mesh, indices } of hand) for (const i of indices) {
          mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
          const radius = profileValue(profiles[name], point.y); if (radius == null) continue;
          const depth = radius - Math.hypot(point.x, point.z); nearest = Math.min(nearest, Math.abs(depth));
          const skinIndex = mesh.geometry.attributes.skinIndex, boneName = skinIndex ? kitchen.objects.rightHand.userData.skeleton.bones[skinIndex.getX(i)].name : mesh.parent.name;
          const finger = boneName.startsWith('finger-') ? boneName.slice(0, 8) : boneName.startsWith('thumb') ? 'thumb' : null;
          if (finger) fingers[finger] = Math.min(fingers[finger] ?? Infinity, Math.abs(depth));
          if (depth > worst.depth) worst = { name, progress, depth, mesh: mesh.name, point: point.toArray() };
        }
        assert.ok(nearest < .002, `${name} must be touched by an actual finger, not hover near the hand`);
        for (const finger of ['finger-0', 'finger-1', 'finger-2', 'finger-3', 'thumb']) assert.ok(fingers[finger] < .002, `${name}: ${finger} must wrap the real surface, not form a loose decorative fist`);
        const nail = kitchen.objects.rightHand.getObjectByName('Thumbnail · dorsal surface'), nailPosition = nail.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse);
        const normal = new THREE.Vector3(0, 1, 0).transformDirection(nail.matrixWorld).transformDirection(inverse), towardBody = new THREE.Vector3(-nailPosition.x, 0, -nailPosition.z).normalize();
        assert.ok(normal.dot(towardBody) < -.2, `${name}: the thumb pad must face the bottle and the nail must face away`);
      }
    }
  }
  assert.ok(heldFrames > 150);
  assert.ok(worst.depth < .001, `A finger penetrates its held bottle: ${JSON.stringify(worst)}`);
});

test('pepper grinding uses opposed pads on the lid and keeps the thumbnail facing away', t => {
  canvasEnvironment(t); const kitchen = createChefKitchen(), simulation = new MorningSimulation(); simulation.launch();
  t.after(() => kitchen.dispose()); const hand = kitchen.objects.leftHand, samples = meshSamples(hand), point = new THREE.Vector3();
  const body = [[0, .025], [.007, .029], [.032, .026], [.061, .017], [.094, .020], [.115, .029], [.123, .025]];
  let worst = 0;
  for (const progress of [.4601, .47, .48, .49, .499]) {
    simulation.state.phase = { id: 'garnish', progress, elapsed: progress * 6.2, duration: 6.2 }; kitchen.update(simulation.state);
    const pepper = kitchen.objects.pepper, cap = pepper.userData.cap, inverse = cap.matrixWorld.clone().invert(), inverseBody = pepper.matrixWorld.clone().invert(), contacts = {};
    for (const { mesh, indices } of samples) for (const i of indices) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld); const world = point.clone(); point.applyMatrix4(inverse);
      const radius = .029 - .002 * THREE.MathUtils.clamp((point.y + .005) / .020, 0, 1), depth = Math.min(radius - Math.hypot(point.x, point.z), point.y + .005, .015 - point.y);
      worst = Math.max(worst, depth);
      const attribute = mesh.geometry.attributes.skinIndex, bone = attribute ? hand.userData.skeleton.bones[attribute.getX(i)].name : mesh.parent.name;
      const digit = bone.startsWith('finger-0') ? 'index' : bone.startsWith('thumb') ? 'thumb' : null;
      if (digit) contacts[digit] = Math.min(contacts[digit] ?? Infinity, Math.abs(depth));
      point.copy(world).applyMatrix4(inverseBody); const bodyRadius = profileValue(body, point.y);
      if (bodyRadius != null) worst = Math.max(worst, bodyRadius - Math.hypot(point.x, point.z));
    }
    for (const digit of ['index', 'thumb']) assert.ok(contacts[digit] < .0015, `${digit} must really turn the mill cap`);
    const nail = hand.getObjectByName('Thumbnail · dorsal surface'), normal = new THREE.Vector3(0, 1, 0).transformDirection(nail.matrixWorld);
    const towardCap = cap.getWorldPosition(new THREE.Vector3()).sub(nail.getWorldPosition(new THREE.Vector3())).normalize();
    assert.ok(normal.dot(towardCap) < -.2, 'The fleshy thumb pad faces the cap; the nail cannot be the pressing surface');
  }
  assert.ok(worst < .0007, `The cap hand enters the mill by ${worst * 1000} mm`);
});

test('butter is pinched at its upper sides with clear fingers above the source dish', t => {
  canvasEnvironment(t); const kitchen = createChefKitchen(), simulation = new MorningSimulation(); simulation.launch();
  t.after(() => kitchen.dispose()); const hand = kitchen.objects.rightHand, samples = meshSamples(hand), point = new THREE.Vector3();
  let worst = 0;
  for (let order = 0; order < 3; order++) {
    while (!(simulation.state.index === order && simulation.state.phase.id === 'butter_pan')) simulation.update(.02);
    for (const progress of [.18, .28, .40, .49]) {
      simulation.state.phase.progress = progress; kitchen.update(simulation.state);
      const pat = kitchen.objects.butter[order], inverse = pat.matrixWorld.clone().invert(), contacts = {}; let lowest = Infinity;
      for (const { mesh, indices } of samples) for (const i of indices) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse); lowest = Math.min(lowest, point.y);
        const qx = Math.abs(point.x) - .009, qy = Math.abs(point.y) - .005, qz = Math.abs(point.z) - .0085;
        const distance = Math.hypot(Math.max(0, qx), Math.max(0, qy), Math.max(0, qz)) + Math.min(Math.max(qx, qy, qz), 0) - .004;
        worst = Math.max(worst, -distance);
        const attribute = mesh.geometry.attributes.skinIndex, bone = attribute ? hand.userData.skeleton.bones[attribute.getX(i)].name : mesh.parent.name;
        const digit = bone.startsWith('finger-0') ? 'index' : bone.startsWith('thumb') ? 'thumb' : null;
        if (digit) contacts[digit] = Math.min(contacts[digit] ?? Infinity, Math.abs(distance));
      }
      assert.ok(lowest > -.003, 'The shallow side pinch stays above the pat bottom and the butter dish');
      for (const digit of ['index', 'thumb']) assert.ok(contacts[digit] < .0015, `${digit} must contact the butter portion`);
      const nail = hand.getObjectByName('Thumbnail · dorsal surface'), normal = new THREE.Vector3(0, 1, 0).transformDirection(nail.matrixWorld);
      const towardPat = pat.getWorldPosition(new THREE.Vector3()).sub(nail.getWorldPosition(new THREE.Vector3())).normalize();
      assert.ok(normal.dot(towardPat) < -.2, 'The fleshy thumb pad presses the butter while its thumbnail faces away');
    }
  }
  assert.ok(worst < .0007, `A fingertip enters the rounded butter pat by ${worst * 1000} mm`);
});

test('cheese is picked up through its lifted edge and released without crossing the thin slice', t => {
  canvasEnvironment(t); const stage = createKitchenStage(), simulation = new MorningSimulation({ seed: 29 }); simulation.launch();
  t.after(() => { stage.kitchen.dispose(); stage.world.dispose(); });
  while (!(simulation.state.index === 1 && simulation.state.phase.id === 'add_cheese')) simulation.update(.02);
  const state = simulation.state, dt = state.phase.duration / 400, hand = stage.kitchen.objects.rightHand, cheese = stage.kitchen.objects.cheese;
  const samples = meshSamples(hand), point = new THREE.Vector3(), local = new THREE.Vector3(), dish = stage.kitchen.anchors.cheese.clone().setY(.956);
  const roundedDistance = (point, width, height, depth, radius) => {
    const x = Math.abs(point.x) - (width / 2 - radius), y = Math.abs(point.y) - (height / 2 - radius), z = Math.abs(point.z) - (depth / 2 - radius);
    return Math.hypot(Math.max(x, 0), Math.max(y, 0), Math.max(z, 0)) + Math.min(Math.max(x, y, z), 0) - radius;
  };
  stage.update(state, dt, { snap: true }); let worst = { depth: 0 }, supportDepth = 0, poses = 0;
  while (state.phase.id === 'add_cheese') {
    stage.update(state, dt); poses++;
    const progress = state.phase.progress, inverse = cheese.matrixWorld.clone().invert(), contacts = {};
    for (const { mesh, indices } of samples) for (const i of indices) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      supportDepth = Math.max(supportDepth, -roundedDistance(local.copy(point).sub(dish), .13, .012, .13, .006));
      point.applyMatrix4(inverse); const distance = roundedDistance(point, .097, .0055, .105, .00275);
      const attribute = mesh.geometry.attributes.skinIndex, bone = attribute ? hand.userData.skeleton.bones[attribute.getX(i)].name : mesh.parent.name;
      if (-distance > worst.depth) worst = { depth: -distance, progress, bone };
      const digit = bone.startsWith('finger-0') ? 'index' : bone.startsWith('thumb') ? 'thumb' : null;
      if (digit) contacts[digit] = Math.min(contacts[digit] ?? Infinity, Math.abs(distance));
    }
    if (progress >= .20 && progress <= .64) for (const digit of ['index', 'thumb']) assert.ok(contacts[digit] < .0015, `${digit} supports the real cheese throughout its carry`);
    if (progress >= .14 && progress <= .20) {
      const farEdge = new THREE.Vector3(0, -.00275, .0525).applyMatrix4(cheese.matrixWorld);
      assert.ok(Math.abs(farEdge.y - (stage.kitchen.anchors.cheese.y - .00275)) < 1e-8, 'The far edge stays on the dish as the grasped corner lifts');
    }
    simulation.update(dt);
  }
  assert.ok(poses > 390, 'The test includes closing, edge entry, carry and final release');
  assert.ok(worst.depth < .0007, `The hand enters the thin slice: ${JSON.stringify(worst)}`);
  assert.ok(supportDepth < .0003, `A finger enters the source dish by ${supportDepth * 1000} mm`);
});

test('the knob pinch contacts the real cylinder throughout its turn without entering the body', t => {
  canvasEnvironment(t); const kitchen = createChefKitchen(), simulation = new MorningSimulation(); simulation.launch();
  t.after(() => kitchen.dispose());
  const hand = kitchen.objects.rightHand, samples = meshSamples(hand), point = new THREE.Vector3(); let worst = 0;
  for (let frame = 0; frame <= 32; frame++) {
    const progress = .30 + .41 * frame / 32;
    simulation.state.phase = { id: 'heat_pan', progress, elapsed: progress * 2, duration: 2 }; kitchen.update(simulation.state);
    const inverse = kitchen.objects.knobs[0].matrixWorld.clone().invert(), contacts = {};
    for (const { mesh, indices } of samples) for (const i of indices) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
      const depth = Math.min(.014 - Math.hypot(point.x, point.y), .010 - Math.abs(point.z)); worst = Math.max(worst, depth);
      const attribute = mesh.geometry.attributes.skinIndex, bone = attribute ? hand.userData.skeleton.bones[attribute.getX(i)].name : mesh.parent.name;
      const digit = bone.startsWith('finger-0') ? 'index' : bone.startsWith('thumb') ? 'thumb' : null;
      if (digit) contacts[digit] = Math.min(contacts[digit] ?? Infinity, Math.abs(depth));
    }
    for (const digit of ['index', 'thumb']) assert.ok(contacts[digit] < .0015, `${digit} must touch the knob rather than mime its turn`);
  }
  assert.ok(worst < .0007, `A finger enters the physical dial by ${worst * 1000} mm`);
});

test('cupped egg hands clear the entire shell with real skin triangles and opposed thumb contact', t => {
  canvasEnvironment(t); const kitchen = createChefKitchen(), simulation = new MorningSimulation(); simulation.launch();
  t.after(() => kitchen.dispose());
  const triangle = new THREE.Triangle(), nearest = new THREE.Vector3(), origin = new THREE.Vector3();
  let worst = 0, triangles = 0;
  for (const progress of [.17, .27, .37, .38]) {
    simulation.state.phase = { id: 'crack_egg', progress, elapsed: progress * 4.4, duration: 4.4 }; kitchen.update(simulation.state);
    const inverseEgg = kitchen.objects.wholeEgg.matrixWorld.clone().invert();
    for (const hand of progress === .38 ? [kitchen.objects.leftHand, kitchen.objects.rightHand] : [kitchen.objects.rightHand]) {
      let contact = Infinity;
      hand.traverse(mesh => {
        if (!mesh.isMesh) return;
        const geometry = mesh.geometry, count = geometry.index?.count ?? geometry.attributes.position.count;
        for (let i = 0; i < count; i += 3) {
          for (const [j, vertex] of [[0, triangle.a], [1, triangle.b], [2, triangle.c]]) mesh.getVertexPosition(geometry.index ? geometry.index.getX(i + j) : i + j, vertex).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverseEgg);
          if (triangle.getArea() < 1e-14) continue; // Closed poles can contain zero-area render triangles.
          triangle.closestPointToPoint(origin, nearest); const distance = nearest.length() - .023;
          worst = Math.max(worst, -distance); contact = Math.min(contact, Math.abs(distance)); triangles++;
        }
      });
      assert.ok(contact < .0015, `A cupped hand must actually support the shell: ${hand.name}, p=${progress}, gap=${contact * 1000} mm`);
    }
  }
  assert.ok(triangles > 20000, 'The test samples complete skin and nail triangles, including gaps between render vertices');
  assert.ok(worst < .0007, `A hand triangle enters the actual shell by ${worst * 1000} mm`);
});

test('thin tomato slices settle after release and garnish fingers remain above the toast', t => {
  canvasEnvironment(t); const kitchen = createChefKitchen(), simulation = new MorningSimulation({ seed: 29 }); simulation.launch();
  t.after(() => kitchen.dispose());
  while (!(simulation.state.currentOrder.menu === 'tomato' && simulation.state.phase.id === 'assemble_tomato')) simulation.update(.02);
  const state = simulation.state, samples = [kitchen.objects.leftHand, kitchen.objects.rightHand].map(meshSamples), point = new THREE.Vector3();
  let worstBread = 0, worstSlice = 0;
  const breadDepth = local => Math.min(.052 - Math.abs(local.x), .056 - Math.abs(local.z), local.y, .022 - local.y);
  for (let i = 0; i < 6; i++) {
    const start = .07 + i * .135, releaseAt = start + .115 - .026, end = start + .115;
    for (const progress of [start, (start + releaseAt) / 2, releaseAt, end]) {
      state.phase.progress = progress; kitchen.update(state);
      const slice = kitchen.objects.slices[i], inverse = slice.matrixWorld.clone().invert(), hand = samples[i % 2 ? 0 : 1];
      if (progress <= releaseAt) for (const { mesh, indices } of hand) for (const index of indices) {
        mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
        worstSlice = Math.max(worstSlice, Math.min(.0305 - Math.hypot(point.x, point.z), point.y, .0076 - point.y));
      }
    }
    state.phase.progress = releaseAt; kitchen.update(state); const releasedHeight = kitchen.objects.slices[i].position.y;
    state.phase.progress = end; kitchen.update(state);
    assert.ok(Math.abs(releasedHeight - kitchen.objects.slices[i].position.y - .018) < 1e-8, 'A thin slice settles 18 mm after the fingers release it');
  }
  while (state.phase.id !== 'garnish') simulation.update(.02);
  for (const progress of [.73, .75, .82, .84, .91, .93, .95]) {
    state.phase.progress = progress; kitchen.update(state); const inverseBread = kitchen.objects.breads[3].matrixWorld.clone().invert();
    for (const { mesh, indices } of samples[1]) for (const i of indices) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverseBread); worstBread = Math.max(worstBread, breadDepth(point));
    }
  }
  assert.ok(worstSlice < .0007, `Precision fingers enter the real tomato slice by ${worstSlice * 1000} mm`);
  assert.ok(worstBread < .0007, `Garnish fingers enter the toast by ${worstBread * 1000} mm`);
});

function segmentDistance(a, b, c, d) {
  const u = b.clone().sub(a), v = d.clone().sub(c), r = a.clone().sub(c);
  const aa = u.lengthSq(), ee = v.lengthSq(), f = v.dot(r), cc = u.dot(r), bb = u.dot(v), denominator = aa * ee - bb * bb;
  let s = denominator ? THREE.MathUtils.clamp((bb * f - cc * ee) / denominator, 0, 1) : 0, q = (bb * s + f) / ee;
  if (q < 0) { q = 0; s = THREE.MathUtils.clamp(-cc / aa, 0, 1); }
  else if (q > 1) { q = 1; s = THREE.MathUtils.clamp((bb - cc) / aa, 0, 1); }
  return a.clone().addScaledVector(u, s).distanceTo(c.clone().addScaledVector(v, q));
}

test('real handle geometry stays between the fingers, including the thin spring-tongs arms', t => {
  canvasEnvironment(t); const kitchen = createChefKitchen(), simulation = new MorningSimulation(); simulation.launch();
  t.after(() => kitchen.dispose());
  const hand = meshSamples(kitchen.objects.rightHand), point = new THREE.Vector3(); let worstBox = 0, worstSteel = 0;
  for (const [phase, tool, center, half, begin, end] of [
    ['transfer_egg', 'turner', [0, .070, .170], [.011, .0075, .0525], 0, .95],
    ['cut_cheese', 'knife', [0, .061, .083], [.009, .011, .0455], .14, .64],
  ]) for (let frame = 0; frame <= 48; frame++) {
    const progress = begin + (end - begin) * frame / 48;
    simulation.state.phase = { id: phase, progress, elapsed: progress * 6, duration: 6 }; kitchen.update(simulation.state);
    const inverse = kitchen.objects[tool].matrixWorld.clone().invert();
    for (const { mesh, indices } of hand) for (const i of indices) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
      worstBox = Math.max(worstBox, Math.min(...center.map((value, axis) => half[axis] - Math.abs(point.getComponent(axis) - value))));
    }
  }
  const leftHand = meshSamples(kitchen.objects.leftHand);
  for (const [phase, values] of [['grip_turner', [.88, .94, 1]], ['transfer_egg', [0, .18, .38]]]) for (const progress of values) {
    simulation.state.phase = { id: phase, progress, elapsed: progress * 6, duration: 6 }; kitchen.update(simulation.state);
    const inverse = kitchen.objects.pan.matrixWorld.clone().multiply(new THREE.Matrix4().makeRotationY(-.80)).invert();
    for (const { mesh, indices } of leftHand) for (const i of indices) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
      worstBox = Math.max(worstBox, Math.min(.014 - Math.abs(point.x), .006 - Math.abs(point.y - .022), .095 - Math.abs(point.z - .225)));
    }
  }
  const fingers = kitchen.objects.rightHand.userData.skeleton.bones.filter(bone => bone.userData.contactCapsule);
  for (const phase of ['flip_toast', 'toast_plate']) for (let frame = 0; frame <= 72; frame++) {
    const progress = .075 + .86 * frame / 72;
    simulation.state.phase = { id: phase, progress, elapsed: progress * 6, duration: 6 }; kitchen.update(simulation.state);
    const steel = [];
    kitchen.objects.tongs.traverse(mesh => {
      if (mesh.geometry?.type === 'TubeGeometry') steel.push({ radius: mesh.geometry.parameters.radius, points: mesh.geometry.parameters.path.getPoints(24).map(point => point.applyMatrix4(mesh.matrixWorld)) });
    });
    // A thin steel tube can sit wholly inside a finger without containing a
    // surface vertex. Capsule volumes catch that case in addition to skin tests.
    for (const bone of fingers) {
      const capsule = bone.userData.contactCapsule;
      const a = new THREE.Vector3(...capsule.from).applyMatrix4(bone.matrixWorld), b = new THREE.Vector3(...capsule.to).applyMatrix4(bone.matrixWorld);
      for (const tube of steel) for (let i = 1; i < tube.points.length; i++) worstSteel = Math.max(worstSteel, capsule.radius + tube.radius - segmentDistance(a, b, tube.points[i - 1], tube.points[i]));
    }
  }
  assert.ok(worstBox < .0007, `Skin enters an offset utensil handle by ${worstBox * 1000} mm`);
  assert.ok(worstSteel < .0007, `Spring steel enters a finger volume by ${worstSteel * 1000} mm`);
});

test('stock and discarded shells sit inside the real bowl profiles without intersecting ceramic', t => {
  canvasEnvironment(t); const kitchen = createChefKitchen(), simulation = new MorningSimulation();
  t.after(() => kitchen.dispose()); kitchen.update(simulation.state);
  const check = (object, anchor, radius, verticalScale) => {
    let worst = 0; const point = new THREE.Vector3();
    for (const { mesh, indices } of meshSamples(object)) for (const i of indices) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      const y = (point.y - .95) / verticalScale, r = Math.hypot(point.x - anchor.x, point.z - anchor.z);
      if (y >= .052) continue;
      const ceramic = profileValue([[0, .004], [radius * .54, .004], [radius * .73, .021], [radius, .050]], r);
      assert.notEqual(ceramic, null, `${object.name} stays inside its bowl below the rim`);
      worst = Math.max(worst, (ceramic - y) * verticalScale);
    }
    assert.ok(worst < .0002, `${object.name} intersects its bowl by ${worst * 1000} mm`);
  };
  check(kitchen.objects.wholeEgg, kitchen.anchors.egg, .070, .65);
  check(kitchen.objects.tomato, kitchen.anchors.tomato, .074, .65);
  simulation.launch(); simulation.state.phase = { id: 'crack_egg', progress: .95, elapsed: 4.18, duration: 4.4 }; simulation.state.food.eggLocation = 'pan'; kitchen.update(simulation.state);
  kitchen.objects.shells.forEach(shell => check(shell, kitchen.anchors.shells, .071, 1));
});

test('the basil bundle retains all three stock leaves until each physical placement', () => {
  const plate = [.48, .977, .02], plant = [1.23, 1.08, -.49];
  for (const boundary of [.65, .70, ...BASIL_PLACEMENTS]) {
    const before = sampleBasilBundle(boundary - 1e-7, plate, plant), after = sampleBasilBundle(boundary + 1e-7, plate, plant);
    before.positions.forEach((position, i) => assert.ok(new THREE.Vector3(...position).distanceTo(new THREE.Vector3(...after.positions[i])) < .00001));
  }
  assert.equal(sampleBasilBundle(.66, plate, plant).picked, true);
  for (const [i, at] of BASIL_PLACEMENTS.entries()) assert.equal(sampleBasilBundle(at, plate, plant).placed, i + 1);
  const finished = sampleBasilBundle(1, plate, plant);
  assert.equal(finished.positions.length, 3); assert.equal(finished.placed, 3);
  assert.ok(finished.positions.every(position => Math.abs(position[0] - plate[0]) <= .02501 && position[1] > plate[1]));
});

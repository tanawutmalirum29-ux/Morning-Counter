import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createChefKitchen } from '../src/chef-kitchen.js';
import { createKitchenStage } from '../src/scene.js';
import { MorningSimulation } from '../src/simulation.js';

function canvasEnvironment(t) {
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
  t.after(() => { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; });
}

function kitchenFixture(t) {
  canvasEnvironment(t);
  const kitchen = createChefKitchen();
  t.after(() => kitchen.dispose());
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

test('the tomato reaches the board before the chef takes the knife from the rear rest', t => {
  const kitchen = kitchenFixture(t), simulation = new MorningSimulation({ seed: 29 });
  simulation.launch(); advanceUntil(simulation, state => state.currentOrder.menu === 'tomato' && state.phase.id === 'slice_tomato');
  const state = simulation.state, knife = kitchen.objects.knife, home = knife.position.clone();
  const sample = progress => { state.phase.progress = progress; state.phase.elapsed = progress * state.phase.duration; kitchen.update(state); };
  for (const progress of [.03, .10, .18, .24, .299]) {
    sample(progress);
    assert.equal(knife.userData.owner, 'counter', 'Pantry pickup must not start a conflicting knife carry');
    assert.ok(knife.position.distanceTo(home) < 1e-10);
    assert.equal(kitchen.objects.rightArm.visible, false, 'The unused right hand rests while the left hand carries the tomato');
  }
  const board = kitchen.anchors.board.clone().add(new THREE.Vector3(.13, .032, 0));
  for (const progress of [.31, .36, .405, .445]) {
    sample(progress);
    assert.ok(kitchen.objects.tomato.position.distanceTo(board) < 1e-10, 'The tomato remains supported on the board during knife pickup');
    assert.equal(kitchen.objects.rightArm.visible, true);
    assert.equal(knife.userData.owner, progress < .40 ? 'counter' : 'chef');
  }
});

test('held wrists and the open knob approach never fold backwards during the live 60 Hz shift', t => {
  canvasEnvironment(t);
  const stage = createKitchenStage(), simulation = new MorningSimulation({ seed: 29 });
  t.after(() => { stage.kitchen.dispose(); stage.world.dispose(); });
  stage.update(simulation.state, 1 / 60, { snap: true }); simulation.launch();
  const hands = ['left', 'right'].map(side => {
    const hand = stage.kitchen.objects[side + 'Hand'];
    return { side, hand, arm: stage.kitchen.objects[side + 'Arm'], index: hand.userData.skeleton.bones.find(bone => bone.name === 'finger-0-0') };
  });
  const forward = new THREE.Vector3(), forearm = new THREE.Vector3(), elbow = new THREE.Vector3(), rotation = new THREE.Quaternion(), visited = new Set();
  let heldFrames = 0, openKnobFrames = 0, worst = { angle: 0 }, worstOpenKnob = { angle: 0 };
  const ingredients = Object.fromEntries(['butter', 'bread'].map(pose => [pose, { held: 0, all: 0, worstHeld: { angle: 0 }, worstAll: { angle: 0 }, orders: new Set() }]));
  while (simulation.state.status !== 'complete' && simulation.state.time < 400) {
    simulation.update(1 / 60); stage.update(simulation.state, 1 / 60);
    for (const { side, hand, arm, index } of hands) {
      const pose = hand.userData.poseKind, profile = hand.userData.poseProfiles[pose];
      if (!arm.visible || pose === 'rest' || !profile) continue;
      const amount = (index.rotation.x - .12) / (profile.fingers[0][0] - .12);
      const joints = arm.userData.joints;
      forward.set(0, 0, 1).applyQuaternion(hand.getWorldQuaternion(rotation));
      forearm.fromArray(joints.wrist).sub(elbow.fromArray(joints.elbow)).normalize();
      const angle = THREE.MathUtils.radToDeg(forward.angleTo(forearm));
      const ingredient = ingredients[pose];
      if (ingredient) {
        const record = { side, pose, order: simulation.state.index, phase: simulation.state.phase.id, progress: simulation.state.phase.progress, angle };
        ingredient.all++; ingredient.orders.add(simulation.state.index);
        if (angle > ingredient.worstAll.angle) ingredient.worstAll = record;
        if (amount >= .98) {
          ingredient.held++;
          if (angle > ingredient.worstHeld.angle) ingredient.worstHeld = record;
        }
      }
      if (pose === 'knob' && simulation.state.phase.id === 'heat_pan' && simulation.state.phase.progress < .30 && joints.curl < .05) {
        openKnobFrames++;
        if (angle > worstOpenKnob.angle) worstOpenKnob = { side, phase: simulation.state.phase.id, progress: simulation.state.phase.progress, angle, wristFreedom: joints.wristFreedom };
      }
      if (amount < .98) continue;
      if (angle > worst.angle) worst = { side, pose, phase: simulation.state.phase.id, progress: simulation.state.phase.progress, angle };
      visited.add(pose); heldFrames++;
    }
  }
  assert.equal(simulation.state.status, 'complete');
  assert.ok(heldFrames > 5000, 'The anatomical check follows actual live camera and elbow motion throughout all three orders');
  for (const pose of ['paper', 'knob', 'oil', 'butter', 'egg', 'bread', 'cheese', 'slice', 'plate', 'pepper_cap', 'pan_handle', 'tongs']) assert.ok(visited.has(pose), `${pose} must have a held-wrist sample`);
  assert.ok(worst.angle < 90, `A closed grip bends backwards against the forearm: ${JSON.stringify(worst)}`);
  assert.ok(openKnobFrames > 5, 'The actual moving-camera replay includes the open dial approach before closing the fingers');
  assert.ok(worstOpenKnob.angle < 90, `A free dial approach bends backwards before contact: ${JSON.stringify(worstOpenKnob)}`);
  // A sideways pinch can pass the global no-backwards guard while still
  // folding the wrist visibly. Check these light ingredient grasps against
  // a tighter practical posture envelope, with their actual moving body.
  for (const [pose, record] of Object.entries(ingredients)) {
    assert.equal(record.orders.size, 3, `${pose} is checked at every menu's pantry and cooking positions`);
    assert.ok(record.held > 100 && record.all > record.held, `${pose} includes formed pinches, approach and release`);
    assert.ok(record.worstHeld.angle < 45, `A formed ${pose} pinch kinks the wrist: ${JSON.stringify(record.worstHeld)}`);
    assert.ok(record.worstAll.angle < 60, `An empty ${pose} reach or withdrawal kinks the wrist: ${JSON.stringify(record.worstAll)}`);
  }
});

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

test('split eggshells retain their own hemispheres with inward cavities and downward opening rims', t => {
  const kitchen = kitchenFixture(t), sample = eggSampler(kitchen), { shells } = kitchen.objects;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), center = new THREE.Vector3(), normal = new THREE.Vector3();
  const rimNormals = [], poles = [];
  sample(.38);
  shells.forEach((shell, i) => {
    const side = i ? 1 : -1, opening = new THREE.Vector3(-side, 0, 0);
    for (const [name, inward] of [['Eggshell exterior', false], ['Eggshell inner membrane', true], ['Eggshell fracture edge', null]]) {
      const mesh = shell.getObjectByName(name); assert.ok(mesh, 'Each shell has separate physical outer, inner and fracture surfaces');
      assert.equal(mesh.material.side, THREE.FrontSide, 'Cavity visibility follows actual mesh winding');
      const geometry = mesh.geometry, positions = geometry.attributes.position, index = geometry.index;
      const count = index?.count || positions.count, rimNormal = new THREE.Vector3(); let faces = 0, farthest = 0;
      for (let vertex = 0; vertex < positions.count; vertex++) {
        a.fromBufferAttribute(positions, vertex);
        assert.ok(a.x * side >= -1e-8, 'The left hand owns the left half and the right hand owns the right half');
        if (!inward && name === 'Eggshell exterior' && a.x * side > farthest) { farthest = a.x * side; poles[i] = a.clone(); }
      }
      for (let triangle = 0; triangle < count; triangle += 3) {
        [a, b, c].forEach((point, k) => point.fromBufferAttribute(positions, index ? index.getX(triangle + k) : triangle + k));
        normal.subVectors(b, a).cross(center.subVectors(c, a));
        if (normal.lengthSq() < 1e-16) continue;
        center.copy(a).add(b).add(c).multiplyScalar(1 / 3); normal.normalize(); faces++;
        if (inward === null) {
          assert.ok(normal.dot(opening) > .9999, 'Fracture triangles face the opening between the halves'); rimNormal.add(normal);
        } else assert.ok(normal.dot(center) * (inward ? -1 : 1) > .01, 'The exterior bulges outward and inner membrane faces the hollow cavity');
      }
      assert.ok(faces > (inward === null ? 20 : 200), 'The direction check covers the full real shell surface');
      if (inward === null) rimNormals[i] = rimNormal.normalize();
    }
  });
  for (const progress of [.38, .48, .58, .68, .77, .85]) {
    sample(progress);
    shells.forEach((shell, i) => {
      const side = i ? 1 : -1, opening = rimNormals[i].clone().applyQuaternion(shell.quaternion), pole = poles[i].clone().applyQuaternion(shell.quaternion);
      const inward = new THREE.Vector3(-side, 0, 0);
      assert.ok(opening.dot(inward) > .80, 'Both cavities keep facing the central opening, forming () rather than )(');
      assert.ok(opening.y <= 1e-8, 'Shells tip their openings down toward the pan instead of turning inside out');
      assert.ok(pole.x * side > .015 && pole.dot(opening) < -.02, 'Convex shell poles remain outside the gap between the hands');
      assert.equal(shell.userData.owner, `${i ? 'right' : 'left'}-hand`);
    });
  }
  sample(.86);
  shells.forEach(shell => assert.equal(shell.userData.owner, 'falling-to-bowl', 'Hands release above the lip instead of entering the waste bowl'));
  sample(.90); const resting = shells.map(snapshot);
  for (const progress of [.94, .97, 1]) {
    sample(progress);
    shells.forEach((shell, i) => {
      assert.equal(shell.userData.owner, 'shell-bowl');
      assert.ok(shell.position.distanceTo(resting[i].position) < 1e-10 && shell.quaternion.angleTo(resting[i].quaternion) < 1e-7, 'The same halves remain supported in the bowl after release');
    });
  }
});

test('egg disposal clears both hands above the bowl and settles the same shells without crossing ceramic', t => {
  const kitchen = kitchenFixture(t), sample = eggSampler(kitchen), { shells, bowls, leftHand, rightHand, leftArm, rightArm } = kitchen.objects;
  const bounds = new THREE.Box3().setFromObject(bowls.shells), point = new THREE.Vector3(), ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  const samples = [leftHand, rightHand].map(hand => {
    const result = []; hand.traverse(mesh => {
      if (!mesh.isMesh) return;
      const p = mesh.geometry.attributes.position, seen = new Set(), indices = [];
      for (let i = 0; i < p.count; i++) {
        const a = mesh.geometry.attributes, key = [p.getX(i), p.getY(i), p.getZ(i), a.skinIndex?.getX(i), a.skinIndex?.getY(i), a.skinWeight?.getX(i)].join(',');
        if (!seen.has(key)) { seen.add(key); indices.push(i); }
      }
      result.push({ mesh, indices });
    }); return result;
  });
  let airborne = 0, settled = 0, inspected = 0;
  for (let frame = 0; frame <= 120; frame++) {
    const progress = .68 + .32 * frame / 120; sample(progress);
    const middle = (shells[0].position.x + shells[1].position.x) / 2;
    samples.forEach((meshes, i) => {
      if (!(i ? rightArm : leftArm).visible) return;
      const side = i ? 1 : -1;
      for (const { mesh, indices } of meshes) for (const vertex of indices) {
        mesh.getVertexPosition(vertex, point).applyMatrix4(mesh.matrixWorld); inspected++;
        assert.ok((point.x - middle) * side >= -.00005, `${mesh.name} crosses the other hand during shell disposal at ${progress}`);
        if (point.x >= bounds.min.x && point.x <= bounds.max.x && point.z >= bounds.min.z && point.z <= bounds.max.z) {
          assert.ok(point.y > bounds.max.y + .001, `Real hand skin enters the bowl opening at ${progress}`);
        }
      }
    });
    if (progress < .86) continue;
    shells.forEach(shell => {
      if (shell.userData.owner === 'falling-to-bowl') airborne++; else if (shell.userData.owner === 'shell-bowl') settled++;
      const outer = shell.getObjectByName('Eggshell exterior'), positions = outer.geometry.attributes.position;
      for (let vertex = 0; vertex < positions.count; vertex++) {
        point.fromBufferAttribute(positions, vertex).applyMatrix4(outer.matrixWorld);
        if (point.y >= bounds.max.y) continue;
        ray.set(point.clone().setY(bounds.max.y + .02), down);
        const support = ray.intersectObject(bowls.shells, true)[0];
        assert.ok(support && point.y >= support.point.y - .00005, `A falling shell intersects actual ceramic at ${progress}`);
      }
    });
  }
  assert.ok(inspected > 100000, 'The release check follows complete deformed hand and nail surfaces');
  assert.ok(airborne > 4 && settled > 30, 'The same shells have a visible gravity fall followed by stable ceramic contact');
});

test('egg pickup clears real ceramic with skin triangles and the two cups never cross into each other', t => {
  const kitchen = kitchenFixture(t), sample = eggSampler(kitchen), { leftHand, rightHand, shells } = kitchen.objects;
  const source = kitchen.objects.bowls.egg.children[0], material = source.material.clone(); material.side = THREE.DoubleSide;
  const ceramic = new THREE.Mesh(source.geometry, material); ceramic.matrixAutoUpdate = false; ceramic.matrix.copy(source.matrixWorld); ceramic.updateMatrixWorld(true);
  t.after(() => material.dispose());
  const bounds = new THREE.Box3().setFromObject(ceramic), triangleBounds = new THREE.Box3(), triangle = new THREE.Triangle();
  const ray = new THREE.Raycaster(), probe = new THREE.Vector3(), direction = new THREE.Vector3(.193, 1, .317).normalize(), edgeDirection = new THREE.Vector3();
  let inspectedEdges = 0;
  for (const progress of [.13, .145, .16, .17, .18, .20, .22, .25]) {
    sample(progress); const points = new Set(), edges = new Set();
    rightHand.traverse(mesh => {
      if (!mesh.isMesh) return; const geometry = mesh.geometry, index = geometry.index, count = index?.count || geometry.attributes.position.count;
      for (let i = 0; i < count; i += 3) {
        [triangle.a, triangle.b, triangle.c].forEach((point, k) => mesh.getVertexPosition(index ? index.getX(i + k) : i + k, point).applyMatrix4(mesh.matrixWorld));
        triangleBounds.makeEmpty().expandByPoint(triangle.a).expandByPoint(triangle.b).expandByPoint(triangle.c);
        if (!triangleBounds.intersectsBox(bounds)) continue;
        const vertices = [triangle.a, triangle.b, triangle.c], keys = vertices.map(point => point.toArray().map(value => value.toFixed(7)).join(','));
        for (let k = 0; k < 3; k++) {
          const point = vertices[k];
          if (!points.has(keys[k]) && bounds.containsPoint(point)) {
            points.add(keys[k]); ray.set(point, direction); ray.near = .000001; ray.far = Infinity;
            const hits = ray.intersectObject(ceramic); let crossings = 0, previous = -Infinity;
            for (const hit of hits) if (hit.distance - previous > .000001) { crossings++; previous = hit.distance; }
            assert.equal(crossings % 2, 0, `Real ${mesh.name} skin is inside stock-bowl ceramic at ${progress}`);
          }
          const next = (k + 1) % 3, key = [keys[k], keys[next]].sort().join('|'); if (edges.has(key)) continue; edges.add(key);
          edgeDirection.subVectors(vertices[next], point); const length = edgeDirection.length(); if (length < .00002) continue;
          ray.set(point, edgeDirection.divideScalar(length)); ray.near = .00001; ray.far = length - .00001; inspectedEdges++;
          assert.equal(ray.intersectObject(ceramic).length, 0, `A real hand triangle cuts the prep-bowl wall at ${progress}`);
        }
      }
    });
  }
  assert.ok(inspectedEdges > 100, 'The bowl check includes triangle edges, so thin ceramic cannot pass between sampled vertices');
  for (const progress of [.38, .42, .50, .60, .68]) {
    sample(progress); const middle = (shells[0].position.x + shells[1].position.x) / 2;
    [leftHand, rightHand].forEach((hand, i) => hand.traverse(mesh => {
      if (!mesh.isMesh) return;
      for (let vertex = 0; vertex < mesh.geometry.attributes.position.count; vertex++) {
        mesh.getVertexPosition(vertex, probe).applyMatrix4(mesh.matrixWorld);
        assert.ok((probe.x - middle) * (i ? 1 : -1) > .0003, 'Each real hand surface stays on its own side of the egg instead of interpenetrating its mirrored partner');
      }
    }));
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

test('egg thumbs face the seam, close at contact, and open before wrist roll on release', t => {
  const kitchen = kitchenFixture(t), sample = eggSampler(kitchen);
  sample(.38);
  for (const [hand, side] of [[kitchen.objects.leftHand, -1], [kitchen.objects.rightHand, 1]]) {
    const bones = hand.userData.skeleton.bones, thumb = bones.find(bone => bone.name === 'thumb-opposition');
    const relative = thumb.getWorldPosition(new THREE.Vector3()).sub(hand.position);
    assert.ok(relative.x * side < 0, 'Thumbs face the seam between the two cupped hands');
    const radial = bones.find(bone => bone.name === 'finger-0-0').getWorldPosition(new THREE.Vector3()).sub(bones.find(bone => bone.name === 'finger-3-0').getWorldPosition(new THREE.Vector3())).normalize();
    assert.ok(radial.y > .99, 'The thumb side points up the shell instead of hanging beneath it');
    const nail = hand.getObjectByName('Thumbnail · dorsal surface'), nailNormal = new THREE.Vector3(0, 1, 0).transformDirection(nail.matrixWorld);
    const center = kitchen.objects.shells[side < 0 ? 0 : 1].getWorldPosition(new THREE.Vector3());
    assert.ok(nailNormal.dot(center.sub(nail.getWorldPosition(new THREE.Vector3())).normalize()) < -.2, 'The thumb presses its fleshy pad against the shell, with the nail facing out');
  }
  const right = kitchen.objects.rightHand, thumb = right.userData.skeleton.bones.find(bone => bone.name === 'thumb-opposition'), index = right.userData.skeleton.bones.find(bone => bone.name === 'finger-0-0');
  sample(.001); const open = index.rotation.x;
  sample(.10); assert.ok(Math.abs(index.rotation.x - open) < 1e-8, 'The fingers stay relaxed until the reach enters its final 30 percent');
  sample(.13); const beginning = index.rotation.x;
  sample(.15); const closing = index.rotation.x;
  sample(.17); const heldIndex = index.rotation.x, heldThumb = thumb.quaternion.clone();
  assert.ok(open < beginning && beginning < closing && closing < heldIndex, 'The fingers close progressively only as they meet the shell');
  sample(.86); const heldRotation = right.quaternion.clone(), releaseWrist = right.position.clone(), releasedShell = kitchen.objects.shells[1].position.clone();
  sample(.87);
  assert.ok(thumb.quaternion.angleTo(heldThumb) > 1e-5, 'The thumb loosens after the shell reaches the bowl');
  assert.ok(heldRotation.angleTo(right.quaternion) < 1e-8, 'The wrist does not roll away while the pads are still releasing');
  assert.ok(kitchen.objects.shells[1].position.y < releasedShell.y, 'The released shell falls from above the rim into its bowl');
  assert.ok(right.position.distanceTo(releaseWrist) < 1e-8, 'The hand releases at its frozen contact instead of following the shell into the bowl');
});

test('bottle thumbs follow the neck and utensil thumbs follow the working end through held turns', t => {
  const kitchen = kitchenFixture(t), simulation = new MorningSimulation(); simulation.launch();
  const hand = kitchen.objects.rightHand, bones = hand.userData.skeleton.bones;
  const index = bones.find(bone => bone.name === 'finger-0-0'), little = bones.find(bone => bone.name === 'finger-3-0');
  const cases = [
    ['oil_pan', 'oil', [.18, .40, .56, .78, .89], [0, 1, 0]],
    ['garnish', 'salt', [.13, .24, .33, .36], [0, 1, 0]],
    ['garnish', 'pepper', [.44, .49, .53, .57], [0, 1, 0]],
    ['transfer_egg', 'turner', [.05, .32, .58, .90], [0, 0, -1]],
    ['cut_cheese', 'knife', [.14, .30, .58, .64], [0, 0, -1]],
    ['flip_toast', 'tongs', [.13, .31, .51, .78, .90], [0, 0, -1]],
  ];
  for (const [phase, name, progressValues, expected] of cases) for (const progress of progressValues) {
    simulation.state.phase = { id: phase, progress, elapsed: progress * 6.2, duration: 6.2 }; kitchen.update(simulation.state);
    const object = kitchen.objects[name]; assert.equal(object.userData.owner, 'chef');
    const radial = index.getWorldPosition(new THREE.Vector3()).sub(little.getWorldPosition(new THREE.Vector3())).normalize().applyQuaternion(object.quaternion.clone().invert());
    const utensil = ['turner', 'knife', 'tongs'].includes(name), workingDirection = new THREE.Vector3(...expected);
    assert.ok(radial.dot(workingDirection) > (utensil ? .50 : .99), `${name} has an upside-down or backwards hand at ${progress}`);
    if (utensil) {
      // A thumb can face the working end while the palm is oblique. Requiring
      // exact radial alignment previously forced the metacarpals straight
      // down and the elbow upward to compensate for that unnatural wrist.
      const palmForward = new THREE.Vector3(0, 0, 1).applyQuaternion(hand.quaternion).applyQuaternion(object.quaternion.clone().invert());
      assert.ok(palmForward.dot(workingDirection) > .65 && palmForward.y > -.80, `${name} approaches along the handle rather than bending the wrist vertically over it`);
    }
  }
});

test('the stove knob physically turns with an attached pinch and stays set after release', t => {
  const kitchen = kitchenFixture(t), simulation = new MorningSimulation(); simulation.launch();
  const state = simulation.state, hand = kitchen.objects.rightHand, knob = kitchen.objects.knobs[0];
  let previous = 0;
  for (const progress of [.30, .38, .45, .52, .60, .65, .71]) {
    state.phase = { id: 'heat_pan', progress, elapsed: progress * 2, duration: 2 }; kitchen.update(state);
    assert.ok(knob.rotation.z <= previous + 1e-8, 'The visible dial rotates steadily while the fingers grasp it'); previous = knob.rotation.z;
    const contact = hand.userData.gripAnchors.knob.clone().applyMatrix4(hand.matrixWorld), expected = knob.position.clone().add(new THREE.Vector3(0, .00025, .01425).applyQuaternion(knob.quaternion));
    assert.ok(contact.distanceTo(expected) < 1e-8, 'The finger pinch stays attached to the physical knob');
  }
  assert.ok(Math.abs(previous + .75) < 1e-8, 'The dial completes its visible quarter-turn gesture');
  state.food.heat = .8; state.phase = { id: 'oil_pan', progress: 0, elapsed: 0, duration: 6.2 }; kitchen.update(state);
  assert.ok(Math.abs(knob.rotation.z + .75) < 1e-8, 'The knob stays set after the hand leaves it');
});

test('returning tongs travel at a controlled speed after the final bread contact', t => {
  const kitchen = kitchenFixture(t), simulation = new MorningSimulation(); simulation.launch();
  advanceUntil(simulation, state => state.index === 1 && state.phase.id === 'toast_plate');
  const state = simulation.state, step = 1 / 60 / state.phase.duration; let previous = null, largest = 0;
  for (let progress = .84; progress <= .9601; progress += step) {
    state.phase.progress = progress; kitchen.update(state);
    const position = kitchen.objects.tongs.position.clone(); if (previous) largest = Math.max(largest, position.distanceTo(previous)); previous = position;
  }
  assert.ok(largest < .050, `The tongs jump ${largest * 1000} mm in one 60 Hz frame`);
  state.phase.progress = .96; kitchen.update(state); const returned = kitchen.objects.tongs.position.clone();
  state.phase.progress = .98; kitchen.update(state); assert.ok(kitchen.objects.tongs.position.distanceTo(returned) < 1e-8, 'The real tool stays on its rest while the hand releases it');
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

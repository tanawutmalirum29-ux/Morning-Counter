import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createChefKitchen } from '../src/chef-kitchen.js';
import { createChefHand } from '../src/hand-rig.js';
import { GRIP_FITS } from '../src/hand-grips.js';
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

function renderSamples(root) {
  const result = [];
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const a = mesh.geometry.attributes, seen = new Set(), indices = [];
    for (let i = 0; i < a.position.count; i++) {
      const key = [a.position.getX(i), a.position.getY(i), a.position.getZ(i), a.skinIndex?.getX(i), a.skinIndex?.getY(i), a.skinWeight?.getX(i)].join(',');
      if (!seen.has(key)) { seen.add(key); indices.push(i); }
    }
    result.push({ mesh, indices });
  });
  return result;
}

function radiusAt(profile, y) {
  if (y < profile[0][0] || y > profile.at(-1)[0]) return null;
  for (let i = 1; i < profile.length; i++) if (y <= profile[i][0]) {
    const [a, r] = profile[i - 1], [b, next] = profile[i];
    return r + (next - r) * (y - a) / (b - a);
  }
  return profile.at(-1)[1];
}

function segmentDistance(a, b, c, d) {
  const u = b.clone().sub(a), v = d.clone().sub(c), r = a.clone().sub(c);
  const aa = u.lengthSq(), ee = v.lengthSq(), f = v.dot(r), cc = u.dot(r), bb = u.dot(v), denominator = aa * ee - bb * bb;
  let s = denominator ? THREE.MathUtils.clamp((bb * f - cc * ee) / denominator, 0, 1) : 0, q = (bb * s + f) / ee;
  if (q < 0) { q = 0; s = THREE.MathUtils.clamp(-cc / aa, 0, 1); }
  else if (q > 1) { q = 1; s = THREE.MathUtils.clamp((bb - cc) / aa, 0, 1); }
  return r.addScaledVector(u, s).addScaledVector(v, -q).length();
}

test('real bottle skin stays clear before ownership, through jar transfer, and after release', t => {
  canvasEnvironment(t);
  const kitchen = createChefKitchen(), simulation = new MorningSimulation(); simulation.launch();
  t.after(() => kitchen.dispose());
  const samples = renderSamples(kitchen.objects.rightHand), point = new THREE.Vector3();
  const profiles = {
    oil: [[.003, .035], [.010, .038], [.132, .038], [.164, .025], [.174, .012], [.214, .012]],
    salt: [[.001, .025], [.014, .029], [.077, .029], [.102, .023]],
    pepper: [[0, .025], [.007, .029], [.032, .026], [.061, .017], [.094, .020], [.115, .029], [.123, .025]],
  };
  let worst = { depth: 0 }, unownedSamples = 0, transferSamples = 0, releaseSamples = 0;
  for (const [phase, names, duration] of [['oil_pan', ['oil'], 6.2], ['garnish', ['salt', 'pepper'], 9]]) {
    for (let frame = 0; frame <= 240; frame++) {
      const progress = frame / 240;
      simulation.state.phase = { id: phase, progress, elapsed: progress * duration, duration };
      kitchen.update(simulation.state);
      for (const name of names) {
        const object = kitchen.objects[name], inverse = object.matrixWorld.clone().invert();
        // Ownership filtering hid 14–26 mm cuts through bottle shoulders in
        // the old test. Every real vertex is checked while the prop is still
        // on the counter, throughout closure, and during the return gesture.
        if (object.userData.owner !== 'chef') unownedSamples++;
        if (phase === 'garnish' && progress >= .37 && progress <= .43) transferSamples++;
        if (progress > .90) releaseSamples++;
        for (const { mesh, indices } of samples) for (const i of indices) {
          mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
          const radius = radiusAt(profiles[name], point.y);
          if (radius == null) continue;
          const depth = radius - Math.hypot(point.x, point.z);
          if (depth > worst.depth) worst = { name, progress, owner: object.userData.owner, mesh: mesh.name, depth };
        }
      }
    }
  }
  assert.ok(unownedSamples > 200 && transferSamples > 20 && releaseSamples > 50, 'The check includes the full unheld hand path, transfer, and release');
  assert.ok(worst.depth < .0007, `Real skin/nails enter a bottle by more than the 0.7 mm soft-contact allowance: ${JSON.stringify(worst)}`);
});

test('the tongs pre-grasp, spring squeeze and complete release keep steel outside the finger volumes', t => {
  canvasEnvironment(t);
  const kitchen = createChefKitchen(), simulation = new MorningSimulation(); simulation.launch();
  t.after(() => kitchen.dispose());
  const bones = kitchen.objects.rightHand.userData.skeleton.bones.filter(bone => bone.userData.contactCapsule);
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  let worst = { depth: 0 }, pregraspFrames = 0, releaseFrames = 0, maximumReleaseSpeed = 0;
  const releaseHistory = new Map();
  const timings = [...new Set([
    ...Array.from({ length: 241 }, (_, i) => i / 240),
    ...Array.from({ length: 97 }, (_, i) => .12 * i / 96),
    ...Array.from({ length: 97 }, (_, i) => .96 + .04 * i / 96),
  ])].sort((a, b) => a - b);
  for (const [phase, duration] of [['flip_toast', 3.2], ['toast_plate', 5.4]]) for (const progress of timings) {
    simulation.state.phase = { id: phase, progress, elapsed: progress * duration, duration };
    kitchen.update(simulation.state);
    if (progress < .12) pregraspFrames++;
    if (progress >= .96) {
      releaseFrames++;
      const wrist = kitchen.objects.rightHand.getWorldPosition(new THREE.Vector3()), previous = releaseHistory.get(phase);
      if (previous && progress - previous.progress > 1e-6) maximumReleaseSpeed = Math.max(maximumReleaseSpeed, wrist.distanceTo(previous.wrist) / ((progress - previous.progress) * duration));
      releaseHistory.set(phase, { progress, wrist });
    }
    const steel = [];
    kitchen.objects.tongs.traverse(mesh => {
      if (mesh.geometry?.type === 'TubeGeometry') steel.push({ radius: mesh.geometry.parameters.radius, points: mesh.geometry.parameters.path.getPoints(24).map(point => point.applyMatrix4(mesh.matrixWorld)) });
    });
    for (const bone of bones) {
      const capsule = bone.userData.contactCapsule;
      a.fromArray(capsule.from).applyMatrix4(bone.matrixWorld); b.fromArray(capsule.to).applyMatrix4(bone.matrixWorld);
      for (const tube of steel) for (let i = 1; i < tube.points.length; i++) {
        const depth = capsule.radius + tube.radius - segmentDistance(a, b, tube.points[i - 1], tube.points[i]);
        if (depth > worst.depth) worst = { phase, progress, bone: bone.name, depth };
      }
    }
  }
  assert.ok(pregraspFrames > 50 && releaseFrames >= 20, 'The full pickup and final withdrawal are included');
  assert.ok(worst.depth < .0007, `A real steel arm enters a digit by more than 0.7 mm: ${JSON.stringify(worst)}`);
  assert.ok(maximumReleaseSpeed < 1.25, `The shortest 3.2-second phase must release nearby instead of racing to the torso: ${maximumReleaseSpeed} m/s`);
});

test('thumb pulp clears adjacent fingers throughout calibrated grasps and the tongs pre-grasp', t => {
  const hand = createChefHand(1);
  t.after(() => hand.traverse(object => { object.geometry?.dispose(); if (Array.isArray(object.material)) object.material.forEach(m => m.dispose()); else object.material?.dispose(); }));
  for (const [name, profile] of Object.entries(GRIP_FITS)) hand.userData.configurePose(name, profile);
  const bones = hand.userData.skeleton.bones;
  const thumbs = bones.filter(bone => ['thumb-mcp', 'thumb-tip'].includes(bone.name)), fingers = bones.filter(bone => bone.name.startsWith('finger-'));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  let worst = { depth: 0 }, pregraspChecked = false;
  for (const pose of Object.keys(GRIP_FITS)) for (const amount of [...Array.from({ length: 33 }, (_, i) => i / 32), .62, .87]) {
    hand.userData.pose(pose, amount); hand.updateMatrixWorld(true);
    if (pose === 'tongs' && amount === .62) pregraspChecked = true;
    for (const thumb of thumbs) for (const finger of fingers) {
      const tc = thumb.userData.contactCapsule, fc = finger.userData.contactCapsule;
      a.fromArray(tc.from).applyMatrix4(thumb.matrixWorld); b.fromArray(tc.to).applyMatrix4(thumb.matrixWorld);
      c.fromArray(fc.from).applyMatrix4(finger.matrixWorld); d.fromArray(fc.to).applyMatrix4(finger.matrixWorld);
      const depth = tc.radius + fc.radius - segmentDistance(a, b, c, d);
      if (depth > worst.depth) worst = { pose, amount, thumb: thumb.name, finger: finger.name, depth };
    }
  }
  assert.ok(pregraspChecked);
  assert.ok(worst.depth < .0007, `A thumb cuts through an adjacent finger beyond the 0.7 mm soft-contact allowance: ${JSON.stringify(worst)}`);
});

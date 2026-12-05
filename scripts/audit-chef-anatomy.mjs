import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createKitchenStage } from '../src/scene.js';
import { MorningSimulation } from '../src/simulation.js';
import { createChefElbowSolver } from '../src/chef-elbow.js';

// This is a real chronological scene/camera/IK replay, not isolated key poses.
// The small canvas shim supplies labels only; it never replaces scene geometry.
globalThis.document = { createElement() {
  return { width: 1, height: 1, getContext: () => new Proxy({
    measureText: value => ({ width: String(value).length * 10 }),
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width, height }),
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
  }, { get: (target, key) => key in target ? target[key] : () => {} }) };
} };

const sourceDirectory = fileURLToPath(new URL('../src/', import.meta.url));
const sourceHashes = Object.fromEntries(fs.readdirSync(sourceDirectory).filter(name => name.endsWith('.js')).sort().map(name =>
  [`src/${name}`, createHash('sha256').update(fs.readFileSync(path.join(sourceDirectory, name))).digest('hex')]));
const option = (name, fallback) => { const index = process.argv.indexOf(name); return index < 0 ? fallback : process.argv[index + 1]; };
const fps = Number(option('--fps', 60)), difficulty = option('--difficulty', 'standard');
if (!Number.isFinite(fps) || fps < 10 || fps > 240) throw new Error('--fps must be between 10 and 240');
if (!['calm', 'standard', 'rush'].includes(difficulty)) throw new Error('--difficulty must be calm, standard or rush');
const dt = 1 / fps, stage = createKitchenStage(), simulation = new MorningSimulation({ seed: 29, difficulty });
const sides = ['left', 'right'], point = new THREE.Vector3(), forward = new THREE.Vector3(), forearm = new THREE.Vector3();
const previous = {}, phases = {}, temporal = { elbow: [], wrist: [], camera: [], relative: [] }, strained = [], failures = [];
const ingredientWrists = Object.fromEntries(['butter', 'bread'].map(pose => [pose, { frames: 0, formedPinches: 0, orders: new Set(), maxFormed: null, maxAll: null }]));
const compare = process.argv.includes('--compare'), optimal = { left: createChefElbowSolver(-1), right: createChefElbowSolver(1) }, alternative = { previous: {}, worstWrist: null, motion: [] };
let frames = 0, heldFrames = 0, freeFrames = 0, limitFrames = 0, fallbackFrames = 0;
let openKnobFrames = 0, worstOpenKnob = null;
let lowHandRaisedElbows = 0, worstLowHandRaise = null, worstClearance = null, worstReach = null, worstLengthError = 0;
let cameraBefore = null;
const round = number => Math.round(number * 1e6) / 1e6;
const compact = vector => vector.toArray().map(round);
const keepLargest = (list, record, key, limit = 12) => {
  list.push(record); list.sort((a, b) => b[key] - a[key]); if (list.length > limit) list.length = limit;
};
function intrusion(p) {
  const { x, y, z } = p;
  if (x > -2.2 && x < 2.2 && z > -.65 && z < .35 && y < .9497) return { surface: 'counter', depth: .95 - y };
  if (x > .255 && x < .825 && z > -.28 && z < .10 && y < .9747 && y > .95) return { surface: 'board', depth: .975 - y };
  if (x > -1.19 && x < -.81 && z > -.305 && z < .005 && y < 1.0047 && y > .95) return { surface: 'grill', depth: 1.005 - y };
  if (Math.hypot(x + .35, z + .12) < .144 && y < 1.035 && y > .95) return { surface: 'pan rim', depth: 1.035 - y };
  return null;
}
stage.update(simulation.state, dt, { snap: true }); simulation.launch();
while (simulation.state.status !== 'complete' && simulation.state.time < 400) {
  simulation.update(dt); stage.update(simulation.state, dt); frames++;
  const state = simulation.state, phase = state.phase.id;
  const context = { order: state.index, phase, progress: round(state.phase.progress), time: round(state.time) };
  const record = phases[phase] ||= { frames: 0, heldFrames: 0, freeFrames: 0, heldAbove70: 0, maxHeld: null, maxFree: null, maxUnheld: null, maxElbowDelta: 0, maxCameraDelta: 0 };
  record.frames++;
  const camera = stage.camera.position.clone(), cameraDelta = cameraBefore ? camera.distanceTo(cameraBefore) : 0;
  record.maxCameraDelta = Math.max(record.maxCameraDelta, cameraDelta);
  const cameraMotion = cameraBefore ? { ...context, delta: round(cameraDelta), before: compact(cameraBefore), after: compact(camera) } : null;
  cameraBefore = camera;
  const frameHands = {};
  for (const side of sides) {
    const arm = stage.kitchen.objects[side + 'Arm'], hand = stage.kitchen.objects[side + 'Hand'];
    if (!arm.visible) { previous[side] = null; alternative.previous[side] = null; continue; }
    const joints = arm.userData.joints, elbow = new THREE.Vector3(...joints.elbow), wrist = new THREE.Vector3(...joints.wrist), shoulder = new THREE.Vector3(...joints.shoulder);
    const pose = hand.userData.poseKind, profile = hand.userData.poseProfiles[pose];
    const curl = joints.curl;
    const tool = stage.kitchen.objects[pose];
    const heldTool = side === 'right' && ['oil', 'salt', 'pepper', 'turner', 'knife', 'tongs'].includes(pose) && tool?.userData.owner === 'chef';
    const held = pose !== 'rest' && (curl >= .98 || heldTool);
    const freedom = joints.wristFreedom || 0;
    forward.set(0, 0, 1).applyQuaternion(hand.quaternion); forearm.copy(wrist).sub(elbow).normalize();
    const angle = THREE.MathUtils.radToDeg(forward.angleTo(forearm));
    const poseRecord = { ...context, side, pose, angle: round(angle), curl: round(curl), wristFreedom: round(freedom), wrist: compact(wrist), elbow: compact(elbow), shoulder: compact(shoulder), handQuaternion: hand.quaternion.toArray().map(round) };
    const ingredient = ingredientWrists[pose];
    if (ingredient) {
      ingredient.frames++; ingredient.orders.add(state.index);
      if (!ingredient.maxAll || angle > ingredient.maxAll.angle) ingredient.maxAll = poseRecord;
      if (curl >= .98) {
        ingredient.formedPinches++;
        if (!ingredient.maxFormed || angle > ingredient.maxFormed.angle) ingredient.maxFormed = poseRecord;
      }
    }
    if (pose === 'knob' && phase === 'heat_pan' && state.phase.progress < .30 && curl < .05) {
      openKnobFrames++;
      if (!worstOpenKnob || angle > worstOpenKnob.angle) worstOpenKnob = poseRecord;
    }
    if (compare) {
      const e = optimal[side].solve({ shoulder, bodyShoulder: new THREE.Vector3(...joints.bodyShoulder), wrist, handQuaternion: hand.quaternion, lateral: new THREE.Vector3(1, 0, 0), curl, kind: pose, frame: frames, snap: true }).clone();
      const a = THREE.MathUtils.radToDeg(forward.angleTo(wrist.clone().sub(e)));
      if (held && (!alternative.worstWrist || a > alternative.worstWrist.angle)) alternative.worstWrist = { ...context, side, angle: round(a), elbow: compact(e), diagnostics: { ...optimal[side].diagnostics } };
      const before = alternative.previous[side];
      if (before) { const delta = e.distanceTo(before.elbow), excess = Math.max(0, delta - wrist.distanceTo(before.wrist) - shoulder.distanceTo(before.shoulder)); keepLargest(alternative.motion, { ...context, side, delta: round(delta), excess: round(excess), held, wrist: compact(wrist), elbow: compact(e), previous: compact(before.elbow) }, 'excess'); }
      alternative.previous[side] = { elbow: e, wrist, shoulder };
    }
    frameHands[side] = { wrist: compact(wrist), elbow: compact(elbow), held, pose };
    if (held) {
      heldFrames++; record.heldFrames++;
      if (!record.maxHeld || angle > record.maxHeld.angle) record.maxHeld = poseRecord;
      if (angle > 70) { record.heldAbove70++; keepLargest(strained, poseRecord, 'angle', 20); }
    } else {
      if (!record.maxUnheld || angle > record.maxUnheld.angle) record.maxUnheld = poseRecord;
      if (freedom > 0) { freeFrames++; record.freeFrames++; if (!record.maxFree || angle > record.maxFree.angle) record.maxFree = poseRecord; }
    }
    if (joints.diagnostics?.limited) limitFrames++;
    if (joints.diagnostics?.fallback) fallbackFrames++;
    const raised = elbow.y - shoulder.y;
    if (wrist.y < shoulder.y - .03 && raised > .005) {
      lowHandRaisedElbows++; if (!worstLowHandRaise || raised > worstLowHandRaise.raise) worstLowHandRaise = { ...poseRecord, raise: round(raised) };
    }
    const lengthError = Math.max(Math.abs(elbow.distanceTo(shoulder) - .28), Math.abs(elbow.distanceTo(wrist) - .25));
    worstLengthError = Math.max(worstLengthError, lengthError);
    if (!worstReach || joints.reachDeficit > worstReach.depth) worstReach = { ...poseRecord, bodyShoulder: joints.bodyShoulder.map(round), depth: round(joints.reachDeficit) };
    if (previous[side]) {
      const before = previous[side], elbowDelta = elbow.distanceTo(before.elbow), wristDelta = wrist.distanceTo(before.wrist), shoulderDelta = shoulder.distanceTo(before.shoulder);
      const excess = Math.max(0, elbowDelta - wristDelta - shoulderDelta);
      const detail = { ...context, beforePhase: before.phase, side, pose, elbowDelta: round(elbowDelta), wristDelta: round(wristDelta), shoulderDelta: round(shoulderDelta), cameraDelta: round(cameraDelta), relativeExcess: round(excess), relativeSpeed: round(excess / dt), curl: round(curl), held };
      record.maxElbowDelta = Math.max(record.maxElbowDelta, elbowDelta);
      keepLargest(temporal.elbow, detail, 'elbowDelta'); keepLargest(temporal.wrist, detail, 'wristDelta'); keepLargest(temporal.relative, detail, 'relativeExcess');
    }
    previous[side] = { phase, elbow, wrist, shoulder };
    if (frames % 6 === 0) for (const mesh of arm.children) {
      if (!mesh.isMesh) continue; // The separate hand is exhaustively sampled in chef-contacts.test.js.
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld); const hit = intrusion(point);
        if (hit && (!worstClearance || hit.depth > worstClearance.depth)) worstClearance = { ...context, side, mesh: mesh.name, ...hit, point: compact(point) };
      }
    }
  }
  if (cameraMotion) keepLargest(temporal.camera, { ...cameraMotion, hands: frameHands }, 'delta');
}
if (simulation.state.status !== 'complete') failures.push('Shift did not complete');
if (worstClearance) failures.push('Cloth or wrist crosses a worktop');
if (worstLengthError > 1e-7) failures.push('A limb changes length');
if (worstReach.depth > .002) failures.push('The shoulder detaches from the body');
if (lowHandRaisedElbows) failures.push('A low working hand raises its elbow above the shoulder');
if (strained.some(item => item.angle >= 90)) failures.push('A held wrist folds backwards');
if (!openKnobFrames || worstOpenKnob?.angle >= 90) failures.push('An open knob approach folds the free wrist backwards');
for (const [pose, record] of Object.entries(ingredientWrists)) {
  record.orders = [...record.orders].sort();
  if (record.orders.length !== 3 || !record.formedPinches) failures.push(`${pose} was not sampled across all three orders`);
  if (record.maxFormed?.angle >= 45) failures.push(`A formed ${pose} pinch exceeds the 45-degree posture envelope`);
  if (record.maxAll?.angle >= 60) failures.push(`An empty ${pose} approach or withdrawal exceeds the 60-degree posture envelope`);
}
if (temporal.relative[0]?.relativeSpeed > 2.7) failures.push('An elbow exceeds 2.7 m/s beyond wrist and shoulder movement (45 mm per 60 Hz frame)');
for (const record of Object.values(phases)) { record.maxElbowDelta = round(record.maxElbowDelta); record.maxCameraDelta = round(record.maxCameraDelta); }
const report = { sourceHashes, replay: { seed: 29, difficulty, fps, dt, status: simulation.state.status, frames, heldFrames, freeFrames }, failures,
  worstLengthError, worstReach, worstClearance, lowHandRaisedElbows, worstLowHandRaise, openKnobFrames, worstOpenKnob,
  limitFrames, fallbackFrames, ingredientWrists, phases, temporal, strained };
if (compare) report.optimalComparison = { worstWrist: alternative.worstWrist, motion: alternative.motion };
stage.kitchen.dispose(); stage.world.dispose();
const output = process.argv.indexOf('--output');
if (output !== -1) { const filename = path.resolve(process.argv[output + 1]); fs.mkdirSync(path.dirname(filename), { recursive: true }); fs.writeFileSync(filename, JSON.stringify(report, null, 2) + '\n'); }
else console.log(JSON.stringify(report, null, 2));
console.log(JSON.stringify({ frames, heldFrames, freeFrames, failures, worstClearance, worstReach, worstLengthError, lowHandRaisedElbows, maxHeld: strained[0], topElbow: temporal.elbow[0], topCamera: temporal.camera[0] }, null, 2));
if (failures.length) process.exitCode = 1;

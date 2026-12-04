import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Quaternion, Vector3 } from 'three';
import { createChefElbowSolver } from '../src/chef-elbow.js';
import { createChefReachFitter, CHEF_SHOULDER_DROP } from '../src/chef-view.js';
import { createChefArm } from '../src/chef-arm.js';

const point = (x, y, z) => new Vector3(x, y, z);

function armFixture(t, side = 1) {
  const arm = createChefArm(side);
  t.after(() => arm.group.traverse(object => {
    object.geometry?.dispose();
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) material?.dispose();
  }));
  return arm;
}

test('paired egg grips retain real arm lengths and keep elbows on their own sides', () => {
  const elbows = [];
  for (const side of [-1, 1]) {
    const solver = createChefElbowSolver(side);
    const shoulder = point(-.35 + side * .22, 1.20, .34);
    const wrist = point(-.35 + side * .05, 1.16, -.08);
    const elbow = solver.solve({ shoulder, wrist, bodyShoulder: shoulder,
      handQuaternion: new Quaternion().setFromEuler(new Euler(0, Math.PI, side * Math.PI / 2)),
      lateral: point(1, 0, 0), curl: 1, kind: 'egg', snap: true }).clone();
    assert.ok(Math.abs(elbow.distanceTo(shoulder) - .28) < 1e-10);
    assert.ok(Math.abs(elbow.distanceTo(wrist) - .25) < 1e-10);
    assert.ok((elbow.x + .35) * side >= .055 - 1e-8, 'A neutral cup must not cross the two arms');
    assert.ok(solver.diagnostics.clearance >= -1e-8);
    assert.equal(solver.diagnostics.fallback, false);
    elbows.push(elbow);
  }
  assert.ok(elbows[1].x - elbows[0].x > .11 - 1e-8);
});

test('passing the hand-forward singularity does not flip an elbow or advance it twice per frame', () => {
  const solver = createChefElbowSolver(1), shoulder = point(.52, 1.38, .55), wrist = point(.40, 1.28, .17);
  const forward = wrist.clone().sub(shoulder).normalize(), base = new Quaternion().setFromUnitVectors(point(0, 0, 1), forward);
  let previous = null;
  for (let frame = 0; frame <= 120; frame++) {
    const rotation = new Quaternion().setFromAxisAngle(point(0, 1, 0), (frame / 120 - .5) * .24);
    const args = { shoulder, wrist, bodyShoulder: shoulder, handQuaternion: rotation.multiply(base),
      lateral: point(1, 0, 0), frame, deltaSeconds: 1 / 60, curl: 1 };
    const first = solver.solve(args).clone();
    assert.ok(first.toArray().every(Number.isFinite));
    if (previous) assert.ok(first.distanceTo(previous) < .030, 'A nearly straight hand cannot invert the elbow');
    const reframed = solver.solve(args).clone();
    assert.ok(first.distanceTo(reframed) < 1e-10, 'The camera reframe must use the same previous-frame elbow');
    previous = reframed;
  }
});

test('moving the torso and wrist together does not spend the elbow swivel budget', () => {
  const solver = createChefElbowSolver(1), shoulder = point(.52, 1.55, .55), wrist = point(.40, 1.45, .17);
  const handQuaternion = new Quaternion().setFromEuler(new Euler(.10, Math.PI, 0));
  let original;
  for (let frame = 0; frame <= 18; frame++) {
    const translation = point(frame * .06, 0, 0);
    const elbow = solver.solve({ shoulder: shoulder.clone().add(translation), wrist: wrist.clone().add(translation),
      handQuaternion, lateral: point(1, 0, 0), curl: 1, frame, deltaSeconds: 1 / 60 }).clone().sub(translation);
    original ||= elbow;
    assert.ok(elbow.distanceTo(original) < 1e-9, 'World translation cannot rotate a fixed anatomical hinge plane');
    assert.equal(solver.diagnostics.limited, false, 'A stationary body-relative arm does not consume swivel speed');
  }
});

test('the advancing body keeps an approaching wrist away from the shoulder singularity', () => {
  const fit = createChefReachFitter(), target = point(0, 1.05, -1);
  for (const sides of [[-1], [1], [-1, 1]]) {
    const position = point(0, 1.48, 0), grips = {};
    for (const side of sides) grips[side < 0 ? 'left' : 'right'] = { active: true, wrist: point(side * .22, 1.20, .10) };
    fit(position, target, grips);
    const lateral = target.clone().sub(position).cross(point(0, 1, 0)).normalize();
    for (const side of sides) {
      const shoulder = position.clone().addScaledVector(lateral, side * .22).add(point(0, -CHEF_SHOULDER_DROP, .10));
      const wrist = grips[side < 0 ? 'left' : 'right'].wrist;
      assert.ok(shoulder.distanceTo(wrist) >= .17 - 1e-8, 'The camera must leave room for a folded, fixed-length arm');
      assert.ok(shoulder.distanceTo(wrist) <= .493 + 1e-8, 'The same correction retains the real maximum reach');
      assert.ok(shoulder.z > wrist.z, 'The body stays behind the approaching hand');
    }
  }
});

test('one close knife approach cannot detach the other arm holding the tomato', () => {
  const fit = createChefReachFitter(), target = point(.5, 1.05, -.10), position = point(.58, 1.48, .27);
  const grips = { left: { active: true, wrist: point(.572, 1.015, -.018) }, right: { active: true, wrist: point(.852, 1.225, .218) } };
  fit(position, target, grips);
  for (const [name, side] of [['left', -1], ['right', 1]]) {
    const shoulder = position.clone().add(point(side * .22, -CHEF_SHOULDER_DROP, .10)), reach = shoulder.distanceTo(grips[name].wrist);
    assert.ok(reach <= .493 + 1e-8, `${name} must retain its physical shoulder without alternating fitter errors`);
    assert.ok(reach >= .17 - 1e-8, `${name} must keep room for the folded elbow in this feasible two-hand pose`);
  }
});

test('looking across the vertical camera axis does not turn the counter-facing shoulders or elbow', t => {
  const arm = armFixture(t), wrist = point(.28, 1.11, -.04), cameraPosition = point(0, 1.48, .34);
  const quaternion = new Quaternion().setFromEuler(new Euler(0, Math.PI, .3));
  let original;
  for (const cameraTarget of [point(0, 1.05, -.30), point(.45, 1.05, .34), point(0, 1.05, .70), point(-.45, 1.05, .34)]) {
    arm.place(wrist, quaternion, 'oil', 1, { cameraPosition, cameraTarget, snap: true });
    const joints = arm.group.userData.joints;
    if (!original) original = joints;
    assert.deepEqual(joints.shoulder, original.shoulder, 'The head look cannot exchange the physical shoulders');
    assert.ok(point(...joints.elbow).distanceTo(point(...original.elbow)) < 1e-10, 'The head look cannot orbit a loaded elbow');
    assert.ok(arm.hand.position.distanceTo(wrist) < 1e-10, 'Head movement never drags the grip contact');
  }
});

test('forearm pronation changes the cuff and palm without orbiting the elbow hinge', t => {
  const arm = armFixture(t), wrist = point(.30, 1.13, -.03), cameraPosition = point(0, 1.48, .35);
  const base = new Quaternion().setFromEuler(new Euler(0, Math.PI, 0));
  let elbow, firstCuff;
  for (const roll of [-1.1, -.55, 0, .55, 1.1]) {
    const quaternion = base.clone().multiply(new Quaternion().setFromAxisAngle(point(0, 0, 1), roll));
    arm.place(wrist, quaternion, 'oil', 1, { cameraPosition, snap: true });
    if (!elbow) { elbow = arm.elbow.clone(); firstCuff = arm.group.getObjectByName('Rounded chef cuff').quaternion.clone(); }
    assert.ok(arm.elbow.distanceTo(elbow) < 1e-10, 'Palm roll must not become shoulder or elbow flexion');
    assert.ok(arm.hand.quaternion.equals(quaternion), 'A held contact retains its exact authored hand frame');
  }
  assert.ok(firstCuff.angleTo(arm.group.getObjectByName('Rounded chef cuff').quaternion) > 1, 'The cuff follows the rotating forearm');
});

test('a low counter reach remains below the shoulder and does not pop as its wrist rolls', () => {
  const solver = createChefElbowSolver(1), shoulder = point(.22, 1.24, .38), lateral = point(1, 0, 0);
  let previous;
  for (let frame = 0; frame <= 180; frame++) {
    const time = frame / 60, wrist = point(.32 + .025 * Math.sin(time), 1.11 + .01 * Math.sin(time * 1.3), -.03 + .015 * Math.cos(time));
    const quaternion = new Quaternion().setFromEuler(new Euler(.16 * Math.sin(time), Math.PI, 0))
      .multiply(new Quaternion().setFromAxisAngle(point(0, 0, 1), Math.sin(time) * 1.2));
    const elbow = solver.solve({ shoulder, wrist, handQuaternion: quaternion, lateral, curl: 1, frame, deltaSeconds: 1 / 60 }).clone();
    assert.ok(elbow.y < shoulder.y - .01, 'Counter work cannot throw a low hand elbow over its shoulder');
    assert.ok(solver.diagnostics.clearance >= -1e-8, 'The real sleeve cross-section clears the worktop');
    assert.ok(Math.abs(elbow.distanceTo(shoulder) - .28) < 1e-10);
    assert.ok(Math.abs(elbow.distanceTo(wrist) - .25) < 1e-10);
    if (previous) assert.ok(elbow.distanceTo(previous) < .018, 'A continuous wrist roll cannot jump to another elbow branch');
    previous = elbow;
  }
});

test('only explicit released-hand freedom relaxes a wrist and it preserves fixed arm/contact positions', t => {
  const arm = armFixture(t), wrist = point(.25, 1.13, -.02), cameraPosition = point(0, 1.48, .35);
  const quaternion = new Quaternion().setFromEuler(new Euler(-Math.PI / 2, Math.PI, 0));
  arm.place(wrist, quaternion, 'egg', 0, { cameraPosition, snap: true });
  assert.ok(arm.hand.quaternion.equals(quaternion), 'Open fingers alone do not authorize moving a possible thumb contact');
  const positions = arm.group.userData.joints;
  arm.place(wrist, quaternion, 'egg', 0, { cameraPosition, snap: true, wristFreedom: 1 });
  const released = arm.group.userData.joints;
  assert.ok(released.wristCorrection > 0, 'The fixture exercises an excessively bent free wrist');
  assert.ok(released.wristAngle <= 50 * Math.PI / 180 + 1e-8);
  assert.deepEqual(released.shoulder, positions.shoulder);
  assert.deepEqual(released.elbow, positions.elbow);
  assert.deepEqual(released.wrist, positions.wrist);
  assert.ok(arm.hand.position.distanceTo(wrist) < 1e-10);
  assert.deepEqual(released.handQuaternion, arm.hand.quaternion.toArray(), 'Diagnostics report the actual rendered hand orientation');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Quaternion, Vector3 } from 'three';
import { createChefElbowSolver } from '../src/chef-elbow.js';
import { createChefReachFitter } from '../src/chef-view.js';

const point = (x, y, z) => new Vector3(x, y, z);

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

test('the advancing body keeps an approaching wrist away from the shoulder singularity', () => {
  const fit = createChefReachFitter(), target = point(0, 1.05, -1);
  for (const sides of [[-1], [1], [-1, 1]]) {
    const position = point(0, 1.48, 0), grips = {};
    for (const side of sides) grips[side < 0 ? 'left' : 'right'] = { active: true, wrist: point(side * .22, 1.20, .10) };
    fit(position, target, grips);
    const lateral = target.clone().sub(position).cross(point(0, 1, 0)).normalize();
    for (const side of sides) {
      const shoulder = position.clone().addScaledVector(lateral, side * .22).add(point(0, -.28, .10));
      const wrist = grips[side < 0 ? 'left' : 'right'].wrist;
      assert.ok(shoulder.distanceTo(wrist) >= .17 - 1e-8, 'The camera must not carry the shoulder through the hand');
      assert.ok(shoulder.distanceTo(wrist) <= .493 + 1e-8, 'The same correction retains the real maximum reach');
      assert.ok(shoulder.z > wrist.z, 'The body stays behind the approaching hand');
    }
  }
});

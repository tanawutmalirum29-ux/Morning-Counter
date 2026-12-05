import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { createKitchenStage } from '../src/scene.js';
import { MorningSimulation } from '../src/simulation.js';

test('the wrist skin stays outward-facing and seamless through live ingredient and tool grips', t => {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement() {
    return { width: 1, height: 1, getContext: () => new Proxy({
      measureText: value => ({ width: String(value).length * 10 }),
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width, height }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} }) };
  } };
  const stage = createKitchenStage(), simulation = new MorningSimulation({ seed: 29 });
  t.after(() => {
    stage.kitchen.dispose(); stage.world.dispose();
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  });
  const poses = new Set(['butter', 'bread', 'knob', 'tongs', 'knife', 'turner']);
  const visited = new Set(), a = new Vector3(), b = new Vector3(), c = new Vector3();
  const center = new Vector3(), outward = new Vector3(), normal = new Vector3(), point = new Vector3();
  let frame = 0, sampled = 0, minimumOutward = 1, maximumSeam = 0, worst = null;
  stage.update(simulation.state, 1 / 30, { snap: true }); simulation.launch();
  while (simulation.state.status !== 'complete' && simulation.state.time < 400) {
    simulation.update(1 / 30); stage.update(simulation.state, 1 / 30);
    if (++frame % 3) continue;
    for (const side of ['left', 'right']) {
      const arm = stage.kitchen.objects[side + 'Arm'];
      if (!arm.visible || !poses.has(arm.userData.joints.pose)) continue;
      const mesh = arm.getObjectByName('Continuous wrist transition'), geometry = mesh.geometry;
      const { rows, segments } = geometry.userData, positions = geometry.attributes.position;
      const normals = geometry.attributes.normal, stride = segments + 1, centers = [];
      visited.add(arm.userData.joints.pose); sampled++;
      for (let row = 0; row < rows; row++) {
        center.set(0, 0, 0);
        for (let j = 0; j < segments; j++) center.add(point.fromBufferAttribute(positions, row * stride + j));
        centers.push(center.clone().divideScalar(segments));
        a.fromBufferAttribute(normals, row * stride); b.fromBufferAttribute(normals, row * stride + segments);
        maximumSeam = Math.max(maximumSeam, a.distanceTo(b));
      }
      // Each real render triangle must face away from the tube's interior.
      // A finite vertex/normal check alone missed the former inner foldover.
      for (let i = 0; i < geometry.index.count; i += 3) {
        const ia = geometry.index.getX(i), ib = geometry.index.getX(i + 1), ic = geometry.index.getX(i + 2);
        a.fromBufferAttribute(positions, ia); b.fromBufferAttribute(positions, ib); c.fromBufferAttribute(positions, ic);
        center.copy(centers[Math.floor(ia / stride)]).add(centers[Math.floor(ib / stride)]).add(centers[Math.floor(ic / stride)]).divideScalar(3);
        outward.copy(a).add(b).add(c).divideScalar(3).sub(center).normalize();
        normal.crossVectors(b.sub(a), c.sub(a)).normalize();
        const facing = normal.dot(outward);
        assert.ok(Number.isFinite(facing), 'The wrist surface cannot contain invalid or collapsed faces');
        if (facing < minimumOutward) {
          minimumOutward = facing;
          worst = { side, phase: simulation.state.phase.id, progress: simulation.state.phase.progress, facing };
        }
      }
    }
  }
  assert.equal(simulation.state.status, 'complete');
  assert.ok(sampled > 500, 'The surface check covers the working shift, including approach and release');
  assert.deepEqual([...visited].sort(), [...poses].sort());
  assert.ok(minimumOutward > 0, `The wrist skin folds inside out: ${JSON.stringify(worst)}`);
  assert.equal(maximumSeam, 0, 'Duplicate ring endpoints must share one lighting normal');
});

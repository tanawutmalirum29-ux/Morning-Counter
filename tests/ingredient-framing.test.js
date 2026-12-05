import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3, MathUtils } from 'three';
import { createKitchenStage } from '../src/scene.js';
import { MorningSimulation } from '../src/simulation.js';

function canvasEnvironment(t) {
  const previous = globalThis.document;
  globalThis.document = { createElement() {
    return { width: 1, height: 1, getContext: () => new Proxy({
      measureText: value => ({ width: String(value).length * 10 }),
      createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4), width, height }),
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => key in target ? target[key] : () => {} }) };
  } };
  t.after(() => { if (previous === undefined) delete globalThis.document; else globalThis.document = previous; });
}

function renderVertices(root) {
  const meshes = [];
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    const attributes = mesh.geometry.attributes, seen = new Set(), indices = [];
    for (let index = 0; index < attributes.position.count; index++) {
      const key = [attributes.position.getX(index), attributes.position.getY(index), attributes.position.getZ(index)];
      for (const name of ['skinIndex', 'skinWeight']) if (attributes[name]) for (let item = 0; item < 4; item++) key.push(attributes[name].getComponent(index, item));
      const identity = key.join(','); if (seen.has(identity)) continue;
      seen.add(identity); indices.push(index);
    }
    meshes.push({ mesh, indices });
  });
  return meshes;
}

// Follow the actual body/camera history. Projecting a contact point or an
// isolated snap pose missed a whole palm crossing the portrait screen edge.
test('the held butter and complete grasping hand stay visible throughout every carry', t => {
  canvasEnvironment(t);
  const layouts = [['portrait', 9 / 16], ['square', 1], ['landscape', 16 / 9]], report = {};
  const dt = 1 / 60, point = new Vector3();
  for (const [layout, aspect] of layouts) {
    const stage = createKitchenStage({ aspect }), simulation = new MorningSimulation({ seed: 29 });
    const hand = renderVertices(stage.kitchen.objects.rightHand);
    const portions = stage.kitchen.objects.butter.map(renderVertices);
    let previousRotation = null, previousPhase = null, frames = 0, lastButter = -1;
    const menus = new Set(), measurements = {}, cameraMotion = { degrees: 0 };
    stage.update(simulation.state, dt, { snap: true }); simulation.launch();
    try {
      while (simulation.state.time < 400) {
        simulation.update(dt); stage.update(simulation.state, dt);
        const state = simulation.state, phase = state.phase.id, progress = state.phase.progress;
        // This is also done by WebGLRenderer before drawing a detached camera.
        stage.camera.updateMatrixWorld(true);
        if (previousRotation && (phase === 'butter_pan' || previousPhase === 'butter_pan')) {
          const degrees = MathUtils.radToDeg(previousRotation.angleTo(stage.camera.quaternion));
          if (degrees > cameraMotion.degrees) Object.assign(cameraMotion, { degrees, order: state.index, phase, progress });
        }
        previousRotation = stage.camera.quaternion.clone(); previousPhase = phase;
        if (phase === 'butter_pan') lastButter = state.index;
        else if (lastButter === 2) break;
        if (phase !== 'butter_pan' || progress < .18 || progress > .50) continue;
        const menu = state.currentOrder.menu; menus.add(menu); frames++;
        const record = measurements[menu] ||= { frames: 0, hand: { edge: 0 }, ingredient: { edge: 0 } }; record.frames++;
        for (const [kind, meshes] of [['hand', hand], ['ingredient', portions[state.index]]]) {
          for (const { mesh, indices } of meshes) for (const index of indices) {
            mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld).project(stage.camera);
            const edge = Math.max(Math.abs(point.x), Math.abs(point.y));
            if (edge > record[kind].edge) record[kind] = { edge, x: point.x, y: point.y, z: point.z, progress, mesh: mesh.name };
            assert.ok(point.z > -1 && point.z < 1, `${layout}: ${kind} lies outside the camera depth range`);
          }
        }
      }
      report[layout] = { frames, cameraMotion, menus: measurements };
      assert.deepEqual([...menus].sort(), ['cheese', 'egg', 'tomato']);
      assert.ok(frames > 200, 'Every held carry must be observed with its live incoming camera history');
      for (const [menu, record] of Object.entries(measurements)) for (const kind of ['hand', 'ingredient']) {
        assert.ok(record[kind].edge < 1, `${layout} ${menu}: the carried ${kind} leaves the screen: ${JSON.stringify(record[kind])}`);
      }
      assert.ok(cameraMotion.degrees < 5, `${layout}: ingredient focus makes an abrupt one-frame head turn: ${JSON.stringify(cameraMotion)}`);
    } finally { stage.kitchen.dispose(); stage.world.dispose(); }
  }
  if (process.env.MORNING_FRAMING_REPORT) console.log(JSON.stringify(report, null, 2));
});

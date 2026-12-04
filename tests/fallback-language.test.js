import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { CAFE } from '../src/cafe-world.js';
import { CanvasKitchenScene } from '../src/fallback-scene.js';
import { MorningSimulation } from '../src/simulation.js';

function captureScene(layout = {}) {
  const calls = { text: [], toast: [], egg: [], hand: [], plate: [], steam: [], stock: [], bottle: [], utensil: [], lines: [] };
  const clipStack = []; let pathRect = null;
  const context = new Proxy({
    clipBottom: Infinity,
    save() { clipStack.push(this.clipBottom); },
    restore() { this.clipBottom = clipStack.pop() ?? Infinity; },
    beginPath() { pathRect = null; },
    rect(x, y, width, height) { pathRect = [x, y, width, height]; },
    clip() { if (pathRect) this.clipBottom = Math.min(this.clipBottom, pathRect[1] + pathRect[3]); },
    lineTo(...args) { calls.lines.push(args); },
    fillText(value) { calls.text.push(String(value)); },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    bezierCurveTo(...args) { calls.steam.push(args); },
  }, { get(target, key) { return key in target ? target[key] : () => {}; } });
  // The native background is irrelevant to dynamic geometry and language.
  // Supplying an image sentinel avoids browser/document dependencies here.
  const scene = Object.assign(Object.create(CanvasKitchenScene.prototype), {
    canvas: { width: 720, height: 1280 }, ctx: context,
    backgrounds: { portrait: {} }, layout, lastRun: -1,
  });
  for (const name of ['toast', 'egg', 'hand', 'plate', 'stock', 'bottle', 'utensil']) {
    scene[`_${name}`] = (_context, ...args) => calls[name].push(args);
  }
  return {
    scene,
    render(state) {
      for (const entries of Object.values(calls)) entries.length = 0;
      scene.render(state);
      return calls;
    },
  };
}

test('fallback starts with empty cookware, without finished food, chef hands or steam', () => {
  const renderer = captureScene();
  const simulation = new MorningSimulation();
  const calls = renderer.render(simulation.state);
  for (const name of ['toast', 'egg', 'hand', 'steam']) assert.equal(calls[name].length, 0, name);
  assert.equal(calls.plate.length, 1, 'Only the empty preparation plate is present');
});

test('fallback copy and physical contacts follow the same completed shift', () => {
  const renderer = captureScene(), seen = new Set(), cutHeights = [], returnLabels = [];
  let simulation;
  simulation = new MorningSimulation({ gripBlocked: true, pathBlocked: true }, event => {
    if (!['phase_changed', 'tomato_cut', 'garnish_contact'].includes(event.type)) return;
    const state = simulation.state, calls = renderer.render(state);
    seen.add(`${state.index}/${state.phase.id}`);
    assert.equal(calls.text.some(value => /[\u0e00-\u0e7f]/.test(value)), false, event.phase);
    if (event.type === 'tomato_cut') {
      assert.equal(calls.hand.length, 1, 'The knife is held at each real cut contact');
      cutHeights.push(calls.hand[0][1]);
    }
    if (event.type === 'garnish_contact') {
      const after = structuredClone(state); after.phase.progress = .95;
      assert.equal(renderer.render(after).hand.length, 0, 'Seasoning hand withdraws after the final contact');
    }
    if (event.phase === 'server_return') {
      returnLabels.push(...calls.text);
      assert.equal(calls.plate.length, state.index + 1, 'Delivered plates remain only at their tables');
      assert.ok(calls.plate.every(([, , radius]) => radius < 40));
    }
  });
  simulation.launch(); simulation.update(999);
  assert.equal(simulation.state.status, 'complete');
  assert.deepEqual(simulation.state.diagnostics.callbackErrors, []);
  assert.ok(seen.size > 65);
  assert.equal(cutHeights.length, 6);
  assert.ok(cutHeights.every(y => Math.abs(y - cutHeights[0]) < .001), 'All six cuts meet the same board surface');
  assert.equal(returnLabels.filter(value => value === 'Return to the counter').length, 3);
});

const v2Layout = JSON.parse(fs.readFileSync(new URL('../public/assets/fallback-layout.json', import.meta.url), 'utf8'));
function stateAt(phase, menu = 'egg') {
  const sim = new MorningSimulation(); sim.launch();
  let guard = 0;
  while ((sim.state.phase.id !== phase || sim.state.currentOrder.menu !== menu) && guard++ < 3000) sim.update(.10);
  assert.ok(guard < 3000, `Reached ${menu}/${phase}`);
  return structuredClone(sim.state);
}

test('v2 fallback starts with stocked pantry, one of each tool, empty dishes and guests waiting at the entrance', () => {
  const renderer = captureScene(v2Layout), sim = new MorningSimulation(), calls = renderer.render(sim.state), frame = renderer.scene.lastFrame;
  assert.equal(frame.schemaVersion, 2);
  assert.equal(frame.zoom, 1, 'Ready shows the whole counter');
  assert.deepEqual(frame.guests.map(g => g.seated), [false, false, false]);
  assert.ok(frame.guests.every(g => g.position[0] < -2.8));
  assert.equal(frame.inventory.filter(item => item.name === 'bread').length, 4);
  assert.equal(frame.inventory.filter(item => item.name === 'butter').length, 3);
  assert.equal(frame.inventory.filter(item => item.name === 'egg').length, 1);
  assert.equal(frame.inventory.filter(item => item.name === 'basil').length, 3);
  assert.deepEqual(frame.tools.map(tool => tool.name).sort(), ['knife', 'oil', 'pepper', 'salt', 'tongs', 'turner']);
  assert.ok(frame.tools.every(tool => tool.owner === 'counter'));
  assert.equal(frame.plates.length, 3, 'The preparation plate and two spare plates are real shift inventory');
  assert.equal(new Set(frame.plates.map(plate => plate.id)).size, 3);
  for (const name of ['toast', 'egg', 'hand', 'steam']) assert.equal(calls[name].length, 0, name);
});

test('oil and seasonings leave their homes, pour from the held container, and return without duplicates', () => {
  const renderer = captureScene(v2Layout), oil = stateAt('oil_pan'), garnish = stateAt('garnish');
  for (const [name, state, useAt, returnAt] of [['oil', oil, .56, .96], ['salt', garnish, .28, .96], ['pepper', garnish, .50, .96]]) {
    const home = v2Layout.portrait.points[name].map((n, i) => n * (i ? 1280 : 720));
    state.phase.progress = useAt;
    const calls = renderer.render(state), frame = renderer.scene.lastFrame, tool = frame.tools.find(item => item.name === name);
    assert.equal(calls.bottle.filter(([id]) => id === name).length, 1, `${name} has one visible container`);
    assert.equal(tool.owner, 'chef');
    assert.ok(Math.hypot(tool.position[0] - home[0], tool.position[1] - home[1]) > 8, `${name} visibly leaves its home`);
    assert.ok(calls.hand.length > 0, `${name} is held`);
    assert.equal(name === 'oil' ? frame.oilStream : frame.seasoning, true);
    state.phase.progress = returnAt;
    const returned = renderer.render(state), rested = renderer.scene.lastFrame.tools.find(item => item.name === name);
    assert.equal(rested.owner, 'counter');
    assert.deepEqual(rested.position, home);
    assert.equal(returned.hand.length, 0, 'Hands withdraw after returning the container');
  }
});

test('v2 delivery preserves all three plate identities, follows specific tables and never restocks consumed bread', () => {
  const renderer = captureScene(v2Layout), deliveredBread = [], plateTables = new Set();
  let sim;
  sim = new MorningSimulation({}, event => {
    if (!['phase_changed', 'order_accepted', 'order_delivered'].includes(event.type)) return;
    renderer.render(sim.state); const frame = renderer.scene.lastFrame;
    assert.equal(frame.plates.length, 3, 'One preparation/delivered plate per order including remaining stack');
    assert.equal(new Set(frame.plates.map(plate => plate.id)).size, 3, 'No copied plate during service or return');
    if (event.type === 'order_accepted') assert.equal(frame.guests[sim.state.index].seated, false, 'Acceptance starts a real walk to the chair');
    for (const plate of frame.plates.filter(item => item.owner === 'customer')) {
      const target = v2Layout.portrait.points[`table${plate.table}`].map((n, i) => n * (i ? 1280 : 720));
      assert.ok(Math.hypot(plate.position[0] - target[0], plate.position[1] - target[1]) < .002);
      plateTables.add(plate.table);
    }
    if (event.type === 'order_delivered') deliveredBread.push(frame.inventory.filter(item => item.name === 'bread').length);
  });
  sim.launch(); sim.update(999);
  assert.deepEqual(sim.state.diagnostics.callbackErrors, []);
  assert.deepEqual(deliveredBread, [3, 1, 0]);
  assert.deepEqual([...plateTables].sort(), [1, 2, 3]);
});

test('source image is fitted without stretching at nonstandard portrait aspect ratios', () => {
  const renderer = captureScene(v2Layout), sim = new MorningSimulation();
  renderer.scene.canvas.width = 390; renderer.scene.canvas.height = 844;
  renderer.render(sim.state);
  assert.equal(renderer.scene.lastFrame.fit, Math.min(390 / 720, 844 / 1280));
  assert.equal(renderer.scene.lastFrame.zoom, 1);
});


test('foreground counter and own tabletop actually clip actors below their projected far edges', () => {
  const renderer = captureScene(v2Layout), actors = [], view = v2Layout.portrait;
  const camera = new PerspectiveCamera(view.camera.fov, view.width / view.height, .025, 40);
  camera.position.fromArray(view.camera.position); camera.lookAt(new Vector3(...view.camera.target)); camera.updateMatrixWorld(true);
  const screenY = point => (1 - new Vector3(...point).project(camera).y) * view.height / 2;
  renderer.scene._actor = (context, pose, _project, index, options) => {
    actors.push({ pose, index, options, clipBottom: context.clipBottom });
    return { position: pose.position.toArray(), seated: pose.sit > .98 };
  };
  renderer.render(new MorningSimulation().state);
  const server = actors.find(actor => actor.options.server), edge = screenY([server.pose.position.x, CAFE.counter.top, CAFE.counter.minZ]);
  assert.ok(Math.abs(server.clipBottom - edge) < 1e-8, 'Actual Canvas clipping ends at the far worktop edge');
  assert.ok(screenY([server.pose.position.x, .07, server.pose.position.z]) > server.clipBottom, 'Leg geometry falls outside the visible clip');
  assert.ok(screenY([server.pose.position.x, 1.58, server.pose.position.z]) < server.clipBottom, 'Head and upper body stay visible');
  actors.length = 0;
  renderer.render(stateAt('cook_front'));
  const guest = actors.find(actor => actor.index === 0), table = CAFE.tables[0];
  assert.ok(guest.pose.sit > .98);
  const tableEdge = screenY([table[0], table[1], table[2] - CAFE.tableRadius]);
  assert.ok(Math.abs(guest.clipBottom - tableEdge) < 1e-8, 'A seated guest cannot paint legs over the tabletop');
  assert.ok(screenY([guest.pose.position.x, 1.245, guest.pose.position.z]) < guest.clipBottom, 'Seated face remains visible');
});

test('oil stream and melting butter target the surface that cooks each menu', () => {
  const renderer = captureScene(v2Layout), view = v2Layout.portrait, radius = view.panRadius[0] * view.width;
  for (const menu of ['egg', 'cheese', 'tomato']) {
    const surface = view.points[menu === 'egg' ? 'pan' : 'grill'].map((n, i) => n * (i ? view.height : view.width));
    const oil = stateAt('oil_pan', menu); oil.phase.progress = .56;
    const poured = renderer.render(oil);
    assert.equal(renderer.scene.lastFrame.oilStream, true);
    assert.ok(poured.lines.some(([x, y]) => Math.abs(x - surface[0]) < 1e-8 && Math.abs(y - surface[1]) < 1e-8), `${menu} oil actually reaches its cooking surface`);
    const butter = stateAt('butter_pan', menu); butter.phase.progress = .65; butter.food.butter = .8;
    const melted = renderer.render(butter);
    assert.ok(melted.stock.some(([name, x, y]) => name === 'butter' && Math.abs(x - (surface[0] - radius * .12)) < 1e-8 && Math.abs(y - surface[1]) < 1e-8), `${menu} butter melts on the same surface`);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { MorningSimulation } from '../src/simulation.js';
import { drawHUD } from '../src/hud.js';
import { gameMenu, gameAriaLabel, gameServiceStatus, hostedNotice, phaseLabel } from '../src/game-copy.js';
import { fitCanvasToBox } from '../src/viewport.js';

function captureText(state) {
  const labels = [];
  const context = new Proxy({
    fillText(value) { labels.push(String(value)); },
    measureText(value) { return { width: String(value).length * 6.4 }; },
    createLinearGradient() { return { addColorStop() {} }; },
  }, { get(target, key) { return key in target ? target[key] : () => {}; } });
  for (const [width, height] of [[360, 640], [640, 360], [360, 360]]) drawHUD(context, state, { width, height });
  return labels;
}

test('captured HUD never inherits Thai simulation recipe, customer, or phase labels', () => {
  const simulation = new MorningSimulation({ gripBlocked: true, pathBlocked: true });
  const checked = new Set();
  const verify = () => {
    const state = simulation.state;
    const key = `${state.index}/${state.phase.id}/${state.ticket.side}/${state.status}/${state.service?.index}/${state.service?.phase.id}`;
    if (checked.has(key)) return;
    checked.add(key);
    const text = captureText(state);
    assert.ok(text.length > 5);
    assert.equal(text.some(value => /[\u0e00-\u0e7f]/.test(value)), false, key);
    assert.doesNotMatch(gameAriaLabel(state), /[\u0e00-\u0e7f]/);
  };
  verify();
  simulation.launch();
  for (let i = 0; i < 15000 && simulation.state.status !== 'complete'; i++) {
    simulation.update(.05);
    verify();
  }
  verify();
  assert.equal(simulation.state.status, 'complete');
  assert.ok(checked.size > 65, 'All recipes and phase families must be exercised');
  simulation.reset(); simulation.launch(); simulation.pause(); verify();
  simulation.reset({ deadlineScale: .001 }); simulation.launch(); simulation.update(999); verify();
  assert.ok(captureText(simulation.state).includes('Timed out'));
});

test('international recipe copy covers three real recipes and all new actions', () => {
  for (const id of ['egg', 'cheese', 'tomato']) {
    const recipe = gameMenu(id);
    assert.equal(recipe.id, id);
    assert.equal(recipe.steps.length, 3);
    assert.equal(recipe.ingredients.length, 4);
    assert.doesNotMatch(JSON.stringify(recipe), /[\u0e00-\u0e7f]/);
  }
  assert.equal(phaseLabel('oil_pan'), 'Oil the cooking surface');
  assert.equal(phaseLabel('server_return'), 'Return to the counter');
  assert.equal(phaseLabel('waiting_service'), 'Finishing service');
  assert.doesNotMatch(hostedNotice('แตะเปิดเสียงก่อนเริ่มกะ'), /[\u0e00-\u0e7f]/);
  assert.doesNotMatch(hostedNotice('ข้อผิดพลาดที่ไม่ได้ระบุ'), /[\u0e00-\u0e7f]/);
});

test('the service cue names the outgoing table without replacing the next chef order', () => {
  const simulation=new MorningSimulation();simulation.launch();
  for(let i=0;i<10000&&!(simulation.state.index===1&&simulation.state.service?.index===0&&simulation.state.currentOrder.acceptedAt!==null);i++)simulation.update(.03);
  const state=simulation.state;
  assert.equal(state.index,1);assert.equal(state.service.index,0);
  assert.match(gameServiceStatus(state),/table 01/i);
  assert.ok(captureText(state).includes('Golden grilled cheese'));
  assert.match(gameAriaLabel(state),/table 01/i);
});

test('the final timer says served at actual table contact and waiting remains accurate after expiry', () => {
  const simulation=new MorningSimulation();simulation.launch();
  for(let i=0;i<20000&&!(simulation.state.index===2&&simulation.state.food.plateLocation==='customer'&&simulation.state.currentOrder.deliveredAt===null);i++)simulation.update(.02);
  assert.equal(simulation.state.currentOrder.deliveredAt,null);assert.equal(simulation.state.food.plateLocation,'customer');
  const labels=captureText(simulation.state);assert.ok(labels.includes('Served'));assert.ok(!labels.includes('On the pass'));
  const failed=new MorningSimulation({serviceDurationScale:12});failed.launch();
  for(let i=0;i<10000&&failed.state.phase.id!=='waiting_service';i++)failed.update(.1);
  assert.equal(failed.state.currentOrder.outcome,'expired');assert.ok(captureText(failed.state).includes('Finishing service'));
});

test('capture bounds never exceed the available portrait, tablet, desktop or landscape viewport', () => {
  const viewports = [[360, 640], [390, 844], [768, 1024], [1364, 936], [844, 390], [319.7, 427.45], [0, 0]];
  for (const [width, height] of viewports) for (const ratio of [9 / 16, 16 / 9, 1]) {
    const fit = fitCanvasToBox(width, height, ratio);
    assert.ok(fit.width <= width && fit.height <= height);
    assert.ok(fit.width >= 0 && fit.height >= 0);
    if (width && height) {
      assert.ok(Math.abs(fit.width - fit.height * ratio) < .03);
      assert.ok(width - fit.width < .02 || height - fit.height < .02, 'Fill one axis without cropping the other');
    }
  }
});

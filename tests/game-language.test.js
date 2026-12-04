import test from 'node:test';
import assert from 'node:assert/strict';
import { MorningSimulation } from '../src/simulation.js';
import { drawHUD } from '../src/hud.js';
import { gameMenu, gameAriaLabel, hostedNotice, phaseLabel } from '../src/game-copy.js';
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
    const key = `${state.index}/${state.phase.id}/${state.ticket.side}/${state.status}`;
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
  assert.doesNotMatch(hostedNotice('แตะเปิดเสียงก่อนเริ่มกะ'), /[\u0e00-\u0e7f]/);
  assert.doesNotMatch(hostedNotice('ข้อผิดพลาดที่ไม่ได้ระบุ'), /[\u0e00-\u0e7f]/);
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

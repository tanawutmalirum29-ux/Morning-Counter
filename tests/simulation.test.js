import test from 'node:test';
import assert from 'node:assert/strict';
import { MorningSimulation, MENU } from '../src/simulation.js';

const near = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const finish = (config = {}, step = 999) => {
  const sim = new MorningSimulation(config);
  sim.launch();
  for (let i = 0; i < 40000 && sim.state.status !== 'complete'; i++) sim.update(step);
  assert.equal(sim.state.status, 'complete');
  return sim;
};
const advanceUntil = (sim, predicate, step = .05) => {
  for (let i = 0; i < 20000 && !predicate(sim.state); i++) sim.update(step);
  assert.ok(predicate(sim.state), `Did not reach requested state: ${sim.state.phase.id}`);
};
const eventsOf = (sim, type) => sim.state.events.filter(e => e.type === type);

test('ready/restart is a frozen first frame; pause freezes cooking and deadlines', () => {
  const sim = new MorningSimulation();
  const initial = JSON.stringify(sim.state);
  sim.update(100);
  assert.equal(JSON.stringify(sim.state), initial);
  assert.equal(sim.launch(), true);
  assert.equal(sim.launch(), false);
  advanceUntil(sim, s => s.phase.id === 'cook_front');
  sim.pause();
  const paused = JSON.stringify(sim.state);
  sim.update(100);
  assert.equal(JSON.stringify(sim.state), paused);
  sim.launch(); sim.update(1);
  assert.equal(sim.state.status, 'running');
  assert.ok(sim.state.food.toastSides[0] > 0);
});

test('twelve standard seeds finish three distinct orders, score each once, then hold 3 seconds', () => {
  const scores = new Set();
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 29]) {
    const sim = finish({ seed });
    const s = sim.state;
    assert.equal(s.orders.length, 3);
    assert.deepEqual(s.orders.map(o => o.menu), ['egg', 'cheese', 'tomato']);
    assert.ok(s.orders.every(o => o.status === 'delivered' && o.outcome === 'success'));
    assert.equal(new Set(s.orders.map(o => o.id)).size, 3);
    assert.equal(s.score, s.orders.reduce((sum, o) => sum + o.score, 0));
    assert.ok(s.score >= 240 && s.score <= 300);
    scores.add(s.score);
    for (const o of s.orders) {
      const contact = eventsOf(sim, 'plate_table_contact').filter(e => e.orderId === o.id);
      const delivered = eventsOf(sim, 'order_delivered').filter(e => e.orderId === o.id);
      assert.equal(contact.length, 1); assert.equal(delivered.length, 1);
      assert.equal(delivered[0].detail.customerId, o.customerId);
      assert.equal(delivered[0].detail.plateId, o.plateId);
      assert.equal(o.scoreBreakdown.completion, 60);
      assert.ok(o.scoreBreakdown.cooking >= 0 && o.scoreBreakdown.cooking <= 25);
      assert.ok(o.scoreBreakdown.plating >= 0 && o.scoreBreakdown.plating <= 15);
      assert.ok(o.deliveredAt > o.handoffAt && o.handoffAt > o.acceptedAt);
    }
    assert.ok(s.closingStartedAt > Math.max(...s.orders.map(o => o.deliveredAt)));
    near(s.completedAt - s.closingStartedAt, 3);
    assert.equal(eventsOf(sim, 'shift_complete').length, 1);
    assert.equal(s.diagnostics.duplicateActions, 0);
    assert.equal(s.diagnostics.callbackErrors.length, 0);
  }
  assert.ok(scores.size > 1, 'Seed changes must affect observable, earned scores.');
});

test('contact events, cooking and scores are independent of frame size', () => {
  const giant = finish({ seed: 29, gripBlocked: true, pathBlocked: true });
  const fine = finish({ seed: 29, gripBlocked: true, pathBlocked: true }, 1 / 60);
  assert.equal(giant.state.score, fine.state.score);
  near(giant.state.time, fine.state.time);
  assert.deepEqual(giant.state.events.map(e => [e.type, e.orderId]), fine.state.events.map(e => [e.type, e.orderId]));
  giant.state.events.forEach((e, i) => near(e.time, fine.state.events[i].time));
  giant.state.orders.forEach((o, i) => {
    near(o.finalFood.eggDoneness, fine.state.orders[i].finalFood.eggDoneness);
    o.finalFood.toastSides.forEach((value, side) => near(value, fine.state.orders[i].finalFood.toastSides[side]));
  });
});

test('rush seed suite includes both reached and missed daily goals with honest zero scores on expiry', () => {
  const outcomes = new Set();
  for (let seed = 1; seed <= 12; seed++) {
    const sim = finish({ seed, difficulty: 'rush' });
    outcomes.add(sim.state.reachedTarget);
    for (const order of sim.state.orders) {
      if (order.outcome === 'expired') {
        assert.equal(order.score, 0);
        assert.equal(order.deliveredAt, null);
        assert.equal(eventsOf(sim, 'plate_table_contact').filter(e => e.orderId === order.id).length, 0);
      }
    }
    assert.equal(sim.state.score >= sim.state.target, sim.state.reachedTarget);
  }
  assert.deepEqual([...outcomes].sort(), [false, true]);
});

test('physical handling time preserves the established playable rush day without disabling expiry', () => {
  const playable = finish({ seed: 29, difficulty: 'rush' });
  assert.equal(playable.state.orders.filter(order => order.status === 'delivered').length, 3);
  assert.equal(playable.state.reachedTarget, true);
  const difficult = finish({ seed: 101, difficulty: 'rush' });
  assert.ok(difficult.state.orders.some(order => order.outcome === 'expired'));
  assert.equal(difficult.state.reachedTarget, false);
});

test('order clock starts at hand acceptance and keeps running while the bot reads the recipe', () => {
  const sim = new MorningSimulation({ seed: 29 });
  sim.launch();
  sim.update(1);
  assert.equal(sim.state.currentOrder.acceptedAt, null);
  assert.equal(sim.state.currentOrder.timer, MENU.egg.timeLimit);
  advanceUntil(sim, s => s.phase.id === 'read_recipe' && s.ticket.side === 'recipe');
  const timer = sim.state.currentOrder.timer;
  sim.update(.25);
  near(sim.state.currentOrder.timer, timer - .25);
  assert.equal(sim.state.ticket.side, 'recipe');
  near(sim.state.currentOrder.expiresAt, sim.state.currentOrder.acceptedAt + 195);
});

test('15 second warning is a stable state and a single event', () => {
  const sim = new MorningSimulation({ orderCount: 1, deadlineScale: .11 });
  sim.launch();
  advanceUntil(sim, s => s.timerWarning);
  assert.ok(sim.state.currentOrder.timer <= 15);
  for (let i = 0; i < 10; i++) { sim.update(.1); assert.equal(sim.state.timerWarning, true); }
  assert.equal(eventsOf(sim, 'order_time_warning').length, 1);
});

test('reaching the pass exactly when the deadline expires gives zero, never a late success', () => {
  const baseline = finish({ seed: 29, orderCount: 1 });
  const order = baseline.state.orders[0];
  const exactLimit = order.handoffAt - order.acceptedAt;
  const sim = finish({ seed: 29, orderCount: 1, deadlineScale: exactLimit / 195 });
  assert.equal(sim.state.orders[0].outcome, 'expired');
  assert.equal(sim.state.score, 0);
  assert.equal(eventsOf(sim, 'plate_table_contact').length, 0);
});

test('expired orders clean up, release the customer slot, and continue through the whole shift', () => {
  const sim = finish({ seed: 29, deadlineScale: .02 });
  assert.equal(sim.state.score, 0);
  assert.equal(sim.state.diagnostics.expired, 3);
  assert.equal(eventsOf(sim, 'order_accepted').length, 3);
  assert.equal(eventsOf(sim, 'cleanup_complete').length, 3);
  assert.equal(eventsOf(sim, 'order_delivered').length, 0);
  assert.ok(sim.state.customers.every(c => c.status === 'left'));
  for (let i = 1; i < 3; i++) {
    const previousCleanup = sim.state.events.find(e => e.type === 'cleanup_complete' && e.orderId === sim.state.orders[i - 1].id);
    const nextArrival = sim.state.events.find(e => e.type === 'phase_changed' && e.detail.next === 'arrival' && e.orderId === sim.state.orders[i].id);
    assert.ok(previousCleanup.time < nextArrival.time);
  }
});

test('grip obstruction retries once and server reroutes the same plate only after chef release', () => {
  const sim = finish({ gripBlocked: true, pathBlocked: true });
  assert.equal(sim.state.diagnostics.gripRetries, 1);
  assert.equal(sim.state.diagnostics.routeRetries, 3);
  assert.equal(sim.state.diagnostics.expired, 0);
  for (const order of sim.state.orders) {
    const own = sim.state.events.filter(e => e.orderId === order.id);
    const timeOf = type => own.find(e => e.type === type).time;
    assert.ok(timeOf('plate_table_contact') < timeOf('chef_released_plate'));
    assert.ok(timeOf('chef_released_plate') < timeOf('server_plate_contact'));
    assert.ok(timeOf('server_plate_contact') < timeOf('server_plate_lifted'));
    assert.ok(timeOf('server_plate_lifted') < timeOf('route_replanned'));
    assert.ok(timeOf('route_replanned') < timeOf('customer_plate_contact'));
    assert.equal(order.routeRetries, 1);
    assert.equal(order.deliveredAt, timeOf('order_delivered'));
  }
});

test('egg changes support only at the authored contact frames and stops cooking when lifted', () => {
  const sim = new MorningSimulation({ orderCount: 1 });
  sim.launch();
  advanceUntil(sim, s => s.phase.id === 'transfer_egg');
  const start = sim.state.time - sim.state.phase.elapsed;
  advanceUntil(sim, s => s.food.eggLocation === 'turner', .01);
  const cooked = sim.state.food.eggDoneness;
  sim.update(.5);
  near(sim.state.food.eggDoneness, cooked);
  assert.equal(sim.state.food.eggLocation, 'turner');
  advanceUntil(sim, s => s.food.eggLocation === 'toast', .01);
  near(eventsOf(sim, 'turner_contact')[0].time - start, 46 / 24);
  near(eventsOf(sim, 'egg_lifted')[0].time - start, 52 / 24);
  near(eventsOf(sim, 'egg_plated')[0].time - start, 103 / 24);
  assert.equal(sim.state.food.plated, true);
});

test('heat contact browns each toast side independently; tomato slice count matches its recipe', () => {
  const sim = new MorningSimulation(); sim.launch();
  advanceUntil(sim, s => s.phase.id === 'cook_front' && s.phase.elapsed > 2);
  assert.ok(sim.state.food.toastSides[0] > 0);
  assert.equal(sim.state.food.toastSides[1], 0);
  advanceUntil(sim, s => s.food.toastSide === 1);
  const front = sim.state.food.toastSides[0];
  sim.update(2);
  near(sim.state.food.toastSides[0], front);
  assert.ok(sim.state.food.toastSides[1] > 0);
  sim.update(999);
  assert.equal(sim.state.orders[2].finalFood.tomatoCuts, 6);
  assert.equal(sim.state.orders[2].finalFood.basilLeaves, 3);
  assert.equal(eventsOf(sim, 'tomato_cut').length, 6);
  assert.ok(sim.state.orders[0].finalFood.butterFilm > .9);
  assert.ok(sim.state.orders[0].finalFood.butter < .1);
});

test('closing can pause/resume and completes once after the full hold', () => {
  const sim = new MorningSimulation({ orderCount: 1 }); sim.launch();
  advanceUntil(sim, s => s.status === 'closing');
  sim.pause();
  const time = sim.state.time;
  sim.update(10); assert.equal(sim.state.time, time);
  sim.launch(); assert.equal(sim.state.status, 'closing');
  sim.update(10); assert.equal(sim.state.status, 'complete');
  const completeTime = sim.state.time;
  sim.update(999); sim.launch(); sim.update(999);
  assert.equal(sim.state.time, completeTime);
  assert.equal(eventsOf(sim, 'shift_complete').length, 1);
});

test('reset clears the old take, preserves settings, and replay with the same seed is deterministic', () => {
  const sim = finish({ seed: 'sunrise' });
  const score = sim.state.score, ids = sim.state.orders.map(o => o.id), run = sim.state.run;
  sim.reset();
  assert.equal(sim.state.status, 'ready'); assert.equal(sim.state.time, 0);
  assert.equal(sim.state.events.length, 0); assert.equal(sim.state.score, 0);
  assert.equal(sim.state.phase.id, 'arrival'); assert.equal(sim.state.run, run + 1);
  sim.launch(); sim.update(999);
  assert.equal(sim.state.score, score);
  assert.deepEqual(sim.state.orders.map(o => o.id), ids);
});

test('reset or pause inside an event callback cannot leak old contacts into the new state', () => {
  let sim;
  sim = new MorningSimulation({}, e => { if (e.type === 'order_accepted') sim.reset({ seed: 77 }); });
  sim.launch(); sim.update(999);
  assert.equal(sim.state.status, 'ready'); assert.equal(sim.state.seed, 77);
  assert.equal(sim.state.time, 0); assert.equal(sim.state.events.length, 0);
  let paused;
  paused = new MorningSimulation({}, e => { if (e.type === 'egg_contact') { paused.update(100); paused.pause(); } });
  paused.launch(); paused.update(999);
  assert.equal(paused.state.status, 'paused');
  assert.equal(paused.state.food.eggLocation, 'pan');
  assert.equal(eventsOf(paused, 'egg_contact').length, 1);
});

test('invalid dt and listener failures cannot corrupt the autonomous shift; audit is a copy', () => {
  const sim = new MorningSimulation({}, () => { throw new Error('audio unavailable'); });
  sim.launch();
  for (const dt of [NaN, Infinity, -1, 0]) sim.update(dt);
  assert.equal(sim.state.time, 0);
  sim.update(999);
  assert.equal(sim.state.status, 'complete');
  assert.equal(sim.state.diagnostics.callbackErrors.length, 8);
  const audit = sim.audit();
  audit.orders[0].score = -999;
  assert.ok(sim.state.orders[0].score > 0);
  assert.ok(sim.state.events.length <= 512);
});

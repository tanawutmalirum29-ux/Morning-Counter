import test from 'node:test';
import assert from 'node:assert/strict';
import { MorningSimulation, activeServiceState, serviceStateForOrder } from '../src/simulation.js';

const near = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
const advanceUntil = (sim, predicate, step = .05) => {
  for (let i = 0; i < 20000 && !predicate(sim.state); i++) sim.update(step);
  assert.ok(predicate(sim.state), `Did not reach requested state: ${sim.state.phase.id}`);
};
const finish = (config, step = 9999) => {
  const sim = new MorningSimulation(config); sim.launch();
  advanceUntil(sim, s => s.status === 'complete', step);
  return sim;
};

test('chef accepts the next order while the same server delivers the preceding plate', () => {
  const observedDeliveries = [];
  let sim;
  sim = new MorningSimulation({ seed: 29 }, event => {
    if (event.type === 'order_delivered') observedDeliveries.push({
      event, chefIndex: sim.state.index, chefPhase: sim.state.phase.id,
      chefFood: sim.state.food, serviceOrderId: sim.state.service.orderId,
    });
  });
  sim.launch();
  advanceUntil(sim, s => s.index === 1 && s.currentOrder.acceptedAt !== null);
  const s = sim.state;
  assert.equal(s.phase.id, 'accept_order');
  assert.equal(s.orders[0].deliveredAt, null);
  assert.equal(s.service.index, 0);
  assert.equal(s.food, s.orders[1].food);
  assert.notEqual(s.food, s.orders[0].food);
  assert.ok(['server_walk', 'customer_receive'].includes(s.service.phase.id));
  sim.update(9999);
  assert.equal(s.status, 'complete');
  for (let i = 1; i < s.orders.length; i++) {
    assert.ok(s.orders[i].acceptedAt < s.orders[i - 1].deliveredAt, 'Next acceptance must not wait for delivery.');
    assert.ok(s.services[i - 1].completedAt > s.orders[i].acceptedAt);
  }
  assert.equal(observedDeliveries.length, 3);
  for (const { event, chefIndex, chefPhase, chefFood, serviceOrderId } of observedDeliveries) {
    const outgoing = s.orders.find(order => order.id === event.orderId);
    assert.equal(event.lane, 'service');
    assert.equal(event.phase, 'customer_receive');
    assert.equal(event.menu, outgoing.menu);
    assert.equal(serviceOrderId, outgoing.id);
    assert.equal(chefFood, s.orders[chefIndex].food);
    assert.ok(!chefPhase.startsWith('server_') && chefPhase !== 'customer_receive');
  }
  assert.equal(observedDeliveries[0].chefIndex, 1);
  assert.equal(observedDeliveries[1].chefIndex, 2);
  assert.ok(s.events.filter(event => event.type === 'phase_changed').every(event => !event.phase.startsWith('server_') && event.phase !== 'customer_receive'));
  assert.equal(s.diagnostics.callbackErrors.length, 0);
});

test('service views retain the original food and scored snapshot while the next dish cooks', () => {
  const sim = new MorningSimulation();
  const originalFood = sim.state.orders.map(order => order.food);
  assert.equal(activeServiceState(sim.state), null);
  assert.equal(serviceStateForOrder(sim.state, 0), null);
  sim.launch();
  advanceUntil(sim, s => s.service !== null);
  const first = sim.state.orders[0], snapshot = structuredClone(first.finalFood);
  const outgoing = activeServiceState(sim.state);
  assert.equal(outgoing.currentOrder, first);
  assert.equal(outgoing.food, originalFood[0]);
  assert.equal(outgoing.phase, sim.state.service.phase);
  assert.equal(activeServiceState(outgoing), outgoing);
  assert.equal(serviceStateForOrder(outgoing, 0), outgoing);
  assert.equal(serviceStateForOrder(sim.state, 1), null);
  assert.equal(first.finalFood.plateLocation, 'pass');
  assert.notEqual(first.finalFood, first.food);
  sim.update(9999);
  for (const order of sim.state.orders) {
    assert.equal(order.food, originalFood[order.index]);
    assert.equal(order.food.plateLocation, 'customer');
    assert.equal(order.finalFood.plateLocation, 'pass');
    const view = serviceStateForOrder(sim.state, order.index);
    assert.equal(view.currentOrder, order);
    assert.equal(view.food, originalFood[order.index]);
    assert.equal(view.phase.id, 'service_complete');
    assert.equal(view.service.status, 'complete');
  }
  assert.deepEqual(first.finalFood, snapshot);
  assert.equal(activeServiceState(sim.state), null);
  assert.equal(serviceStateForOrder(sim.state, 99), null);
});

test('pause freezes chef cooking, server walking and both clocks together', () => {
  const sim = new MorningSimulation(); sim.launch();
  advanceUntil(sim, s => s.index === 1 && s.currentOrder.acceptedAt !== null && s.service?.phase.id === 'server_walk');
  const timer = sim.state.currentOrder.timer;
  const serviceElapsed = sim.state.service.phase.elapsed;
  sim.pause();
  const paused = JSON.stringify(sim.state);
  sim.update(999);
  assert.equal(JSON.stringify(sim.state), paused);
  sim.launch(); sim.update(.1);
  near(sim.state.currentOrder.timer, timer - .1);
  near(sim.state.service.phase.elapsed, serviceElapsed + .1);
  sim.update(999);
  assert.equal(sim.state.status, 'complete');
});

test('a busy server permits one waiting pass plate and makes the chef wait before lifting another', () => {
  const sim = new MorningSimulation({ serviceDurationScale: 8 }); sim.launch();
  let sawQueued = false, sawWait = false;
  for (let frame = 0; frame < 6000 && sim.state.status !== 'complete'; frame++) {
    sim.update(.37);
    const s = sim.state;
    const onPass = s.orders.filter(order => order.food.plateLocation === 'pass');
    assert.ok(onPass.length <= 1, 'Two physical plates cannot occupy the same pass.');
    assert.equal(s.pass.orderId, onPass[0]?.id || null);
    assert.ok(s.services.filter(job => job.status === 'active').length <= 1);
    assert.ok(s.services.filter(job => job.status === 'queued').length <= 1);
    assert.ok(s.orders.filter(order => order.serverHolding).length <= 1);
    if (s.service) assert.equal(s.service.orderId, s.server.orderId);
    sawQueued ||= s.services.some(job => job.status === 'queued');
    if (s.phase.id === 'wait_for_pass') {
      sawWait = true;
      assert.equal(s.food.plateLocation, 'board');
      assert.equal(s.chef.holding, null);
      assert.notEqual(s.pass.orderId, s.currentOrder.id);
      assert.equal(s.currentOrder.handoffAt, null);
      assert.ok(s.currentOrder.timer > 0);
      assert.equal(s.phase.progress, 0);
    }
  }
  assert.equal(sim.state.status, 'complete');
  assert.equal(sawQueued, true);
  assert.equal(sawWait, true);
  assert.ok(sim.state.orders.every(order => order.status === 'delivered'));
  for (let i = 1; i < sim.state.services.length; i++) near(sim.state.services[i].startedAt, sim.state.services[i - 1].completedAt);
  assert.equal(sim.state.diagnostics.duplicateActions, 0);
  assert.equal(sim.state.events.filter(event => event.type === 'plate_table_contact').length, 3);
  assert.equal(sim.state.events.filter(event => event.type === 'order_delivered').length, 3);
});

test('a pass wait can expire honestly while earlier successful services continue to completion', () => {
  const sim = finish({ serviceDurationScale: 12 });
  const s = sim.state, last = s.orders[2];
  assert.equal(last.outcome, 'expired');
  assert.equal(last.score, 0);
  assert.equal(last.handoffAt, null);
  assert.equal(last.deliveredAt, null);
  assert.equal(s.services.length, 2);
  assert.ok(s.services.every(job => job.status === 'complete'));
  assert.ok(s.orders.slice(0, 2).every(order => order.status === 'delivered'));
  assert.equal(s.pass.orderId, null);
  assert.equal(s.score, s.orders[0].score + s.orders[1].score);
  const wait = s.events.find(event => event.type === 'phase_changed' && event.phase === 'wait_for_pass');
  const expired = s.events.find(event => event.type === 'order_expired');
  assert.equal(wait.orderId, last.id);
  near(expired.time, last.expiresAt);
  assert.ok(expired.time > wait.time);
  near(s.closingStartedAt, s.services.at(-1).completedAt);
  near(s.completedAt - s.closingStartedAt, 3);
});

test('concurrent queue contacts are frame independent and the closing hold begins only after return', () => {
  const config = { serviceDurationScale: 8, pathBlocked: true, gripBlocked: true };
  const giant = finish(config), fine = finish(config, .04);
  assert.equal(giant.state.score, fine.state.score);
  assert.deepEqual(giant.state.events.map(event => [event.type, event.orderId, event.phase, event.lane]), fine.state.events.map(event => [event.type, event.orderId, event.phase, event.lane]));
  giant.state.events.forEach((event, i) => near(event.time, fine.state.events[i].time));
  giant.state.services.forEach((job, i) => {
    near(job.startedAt, fine.state.services[i].startedAt);
    near(job.completedAt, fine.state.services[i].completedAt);
    assert.ok(job.completedAt > giant.state.orders[i].deliveredAt);
  });
  near(giant.state.closingStartedAt, giant.state.services.at(-1).completedAt);
  near(giant.state.completedAt - giant.state.closingStartedAt, 3);
  assert.equal(giant.state.events.filter(event => event.type === 'shift_complete').length, 1);
  assert.equal(giant.state.events.filter(event => event.type === 'service_complete').length, 3);
});

test('pausing at release retains the queued plate and resuming starts one service exactly once', () => {
  let sim;
  sim = new MorningSimulation({}, event => { if (event.type === 'chef_released_plate' && sim.state.index === 0) sim.pause(); });
  sim.launch(); sim.update(999);
  assert.equal(sim.state.status, 'paused');
  assert.equal(sim.state.services.length, 1);
  assert.equal(sim.state.services[0].status, 'queued');
  assert.equal(sim.state.service, null);
  assert.equal(sim.state.pass.orderId, sim.state.orders[0].id);
  sim.launch(); sim.update(999);
  assert.equal(sim.state.status, 'complete');
  assert.equal(sim.state.services.length, 3);
  for (const job of sim.state.services) {
    assert.equal(sim.state.events.filter(event => event.orderId === job.orderId && event.type === 'service_phase_changed' && event.phase === 'server_pickup').length, 1);
  }
});

test('reset or pause inside a service callback does not mutate the current chef or leak an old job', () => {
  let resetSim;
  resetSim = new MorningSimulation({}, event => {
    if (event.type === 'server_plate_lifted') resetSim.reset({ seed: 77 });
  });
  resetSim.launch(); resetSim.update(999);
  assert.equal(resetSim.state.seed, 77);
  assert.equal(resetSim.state.status, 'ready');
  assert.equal(resetSim.state.time, 0);
  assert.equal(resetSim.state.events.length, 0);
  assert.equal(resetSim.state.services.length, 0);
  assert.equal(resetSim.state.service, null);
  assert.equal(resetSim.state.pass.orderId, null);
  let paused;
  paused = new MorningSimulation({}, event => {
    if (event.type === 'order_delivered' && event.menu === 'egg') {
      paused.update(100); paused.pause();
    }
  });
  paused.launch(); paused.update(999);
  assert.equal(paused.state.status, 'paused');
  assert.equal(paused.state.index, 1);
  assert.equal(paused.state.currentOrder.menu, 'cheese');
  assert.equal(paused.state.service.index, 0);
  assert.equal(paused.state.orders[0].deliveredAt, paused.state.time);
  assert.notEqual(paused.state.phase.id, 'customer_receive');
  paused.launch(); paused.update(999);
  assert.equal(paused.state.status, 'complete');
  assert.equal(paused.state.events.filter(event => event.type === 'order_delivered').length, 3);
  assert.equal(paused.state.diagnostics.callbackErrors.length, 0);
});


test('expired guests clear the entrance before the next arrival without delaying successful cleanup', () => {
  const failed = finish({ deadlineScale: .02 });
  const success = finish({ seed: 29 });
  for (let i = 0; i < failed.state.orders.length; i++) {
    const order = failed.state.orders[i];
    near(order.expiredAt, order.expiresAt);
    assert.ok(order.customerClearAt > order.expiredAt);
    const nextArrival = failed.state.events.find(event => event.type === 'phase_changed' && event.phase === 'arrival' && event.orderId === failed.state.orders[i + 1]?.id);
    if (nextArrival) near(nextArrival.time, order.customerClearAt);
    else assert.ok(failed.state.closingStartedAt >= order.customerClearAt - 1e-7);
  }
  for (const order of success.state.orders) {
    assert.equal(order.expiredAt, null);
    assert.equal(order.customerClearAt, null);
  }
  assert.ok(success.state.orders[1].acceptedAt < success.state.orders[0].deliveredAt);
});

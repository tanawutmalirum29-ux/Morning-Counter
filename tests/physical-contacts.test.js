import test from 'node:test';
import assert from 'node:assert/strict';
import { MorningSimulation } from '../src/simulation.js';
import { createAudioEngine } from '../src/audio.js';

function recordShift() {
  const contacts = [];
  const simulation = new MorningSimulation({}, event => {
    contacts.push({ ...event, food: structuredClone(simulation.state.food) });
  });
  simulation.launch(); simulation.update(999);
  assert.equal(simulation.state.status, 'complete');
  assert.deepEqual(simulation.state.diagnostics.callbackErrors, []);
  return { simulation, contacts };
}

test('preparing or restarting a shift leaves a cold pan and untouched food before launch', () => {
  const simulation = new MorningSimulation();
  const empty = () => {
    const food = simulation.state.food;
    for (const key of ['heat', 'heatTarget', 'sizzle', 'oilFilm', 'butter', 'butterFilm', 'eggDoneness', 'tomatoCuts', 'basilLeaves']) {
      assert.equal(food[key], 0, key);
    }
    assert.deepEqual(food.toastSides, [0, 0]);
    assert.equal(food.eggLocation, 'none');
    assert.equal(food.toastOnHeat, false);
    for (const key of ['salted', 'peppered', 'seasoning', 'tomatoTaken', 'tomatoPlated', 'plated']) assert.equal(food[key], false, key);
    assert.equal(simulation.state.ticket.visible, false);
    assert.equal(simulation.state.events.length, 0);
  };
  empty(); simulation.update(999); empty();
  simulation.launch(); simulation.update(999); simulation.reset(); empty();
});

test('oil and butter contact precede the raw egg, and dry heat cannot cook food that is not present', () => {
  const { simulation, contacts } = recordShift();
  for (const order of simulation.state.orders) {
    const own = contacts.filter(event => event.orderId === order.id);
    const only = type => {
      const matches = own.filter(event => event.type === type);
      assert.equal(matches.length, 1, `${order.menu}: exactly one ${type}`);
      return matches[0];
    };
    const heat = only('heat_started'), oil = only('oil_contact'), returned = only('oil_returned'), butter = only('butter_contact');
    assert.ok(heat.time < oil.time && oil.time < returned.time && returned.time < butter.time);
    assert.equal(heat.food.oilFilm, 0); assert.equal(heat.food.butter, 0); assert.equal(heat.food.sizzle, 0);
    assert.equal(oil.food.oilFilm, 1); assert.equal(oil.food.butter, 0); assert.equal(oil.food.eggLocation, 'none');
    assert.deepEqual(oil.food.toastSides, [0, 0]);
    assert.equal(butter.food.oilFilm, 1); assert.equal(butter.food.butter, 1);
    if (order.menu === 'egg') {
      const cracked = only('egg_cracked'), landed = only('egg_contact');
      assert.ok(butter.time < cracked.time && cracked.time < landed.time);
      assert.equal(cracked.food.eggLocation, 'none');
      assert.equal(landed.food.eggLocation, 'pan'); assert.equal(landed.food.eggDoneness, 0);
      assert.ok(landed.food.butterFilm > 0, 'Butter is already melting before the egg reaches the pan');
    } else assert.equal(own.filter(event => event.type === 'egg_contact').length, 0);
  }
});

test('each dish receives salt and pepper once; tomato preparation adds six cuts and three individual leaves', () => {
  const { simulation, contacts } = recordShift();
  for (const order of simulation.state.orders) {
    const own = contacts.filter(event => event.orderId === order.id);
    const salt = own.filter(event => event.type === 'salt_contact'), pepper = own.filter(event => event.type === 'pepper_contact');
    const finish = own.filter(event => event.type === 'garnish_contact'), handoff = own.find(event => event.type === 'plate_table_contact');
    assert.equal(salt.length, 1); assert.equal(pepper.length, 1); assert.equal(finish.length, 1);
    assert.ok(salt[0].time < pepper[0].time && pepper[0].time < finish[0].time && finish[0].time < handoff.time);
    assert.equal(salt[0].food.salted, true); assert.equal(salt[0].food.peppered, false); assert.equal(salt[0].food.seasoning, false);
    assert.equal(pepper[0].food.peppered, true); assert.equal(pepper[0].food.seasoning, false);
    assert.equal(finish[0].food.seasoning, true);
    const cuts = own.filter(event => event.type === 'tomato_cut'), leaves = own.filter(event => event.type === 'basil_placed');
    if (order.menu === 'tomato') {
      assert.deepEqual(cuts.map(event => event.food.tomatoCuts), [1, 2, 3, 4, 5, 6]);
      assert.deepEqual(leaves.map(event => event.food.basilLeaves), [1, 2, 3]);
      assert.ok(cuts.at(-1).time < own.find(event => event.type === 'tomato_plated').time);
      assert.ok(pepper[0].time < leaves[0].time && leaves.at(-1).time < finish[0].time);
    } else { assert.equal(cuts.length, 0); assert.equal(leaves.length, 0); }
    assert.ok(order.finalFood.salted && order.finalFood.peppered && order.finalFood.seasoning);
  }
});

class AudioParamFixture {
  value = 0;
  setValueAtTime(value) { this.value = value; }
  setTargetAtTime(value) { this.value = value; }
  cancelScheduledValues() {}
}
class AudioNodeFixture {
  gain = new AudioParamFixture(); frequency = new AudioParamFixture(); Q = new AudioParamFixture(); pan = new AudioParamFixture();
  threshold = new AudioParamFixture(); knee = new AudioParamFixture(); ratio = new AudioParamFixture(); attack = new AudioParamFixture(); release = new AudioParamFixture();
  connect(node) { return node; }
  disconnect() {}
  start(time) { this.started = time ?? 0; if (!this.loop) this.onended?.(); }
  stop() {}
}
class AudioContextFixture {
  state = 'suspended'; sampleRate = 48000; currentTime = 0; destination = new AudioNodeFixture(); sources = [];
  createGain() { return new AudioNodeFixture(); }
  createBiquadFilter() { return new AudioNodeFixture(); }
  createStereoPanner() { return new AudioNodeFixture(); }
  createDynamicsCompressor() { return new AudioNodeFixture(); }
  createBufferSource() { const node = new AudioNodeFixture(); this.sources.push(node); return node; }
  createBuffer(_channels, length) { const samples = new Float32Array(length); return { getChannelData: () => samples }; }
  createMediaStreamDestination() { return Object.assign(new AudioNodeFixture(), { stream: { getTracks: () => [] } }); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}

test('new ingredient contacts and return footsteps reach audible Foley buffers only during active play', async t => {
  const audio = createAudioEngine({ environment: { AudioContext: AudioContextFixture } });
  t.after(() => audio.dispose());
  await audio.unlock();
  assert.equal(audio.event('oil_contact'), false, 'Ready state has no contact sounds');
  const selected = new Set(['oil_contact', 'oil_returned', 'salt_contact', 'pepper_contact', 'basil_placed']);
  const heard = [], returnSteps = [];
  const simulation = new MorningSimulation({}, event => {
    if (!selected.has(event.type) && !(event.type === 'footstep' && event.phase === 'server_return')) return;
    audio.context.currentTime = event.time;
    const before = audio.context.sources.length;
    assert.equal(audio.event(event.type, event.detail), true, event.type);
    assert.equal(audio.context.sources.length, before + 1);
    const voice = audio.context.sources.at(-1), samples = voice.buffer.getChannelData(0);
    assert.equal(voice.started, event.time);
    assert.ok(samples.some(sample => Math.abs(sample) > .0001), `${event.type} has non-silent audio data`);
    heard.push(event.type);
    if (event.phase === 'server_return') returnSteps.push(event);
  });
  simulation.launch(); audio.update({ playing: true }); simulation.update(999);
  assert.deepEqual(simulation.state.diagnostics.callbackErrors, []);
  for (const name of selected) assert.equal(heard.filter(type => type === name).length, 3, name);
  for (const order of simulation.state.orders) {
    const steps = returnSteps.filter(event => event.orderId === order.id);
    assert.ok(steps.length > 0 && steps.every(event => event.time > order.deliveredAt));
  }
  audio.update({ playing: false });
  assert.equal(audio.event('pepper_contact'), false, 'Paused/finished play does not trigger seasoning sound');
});

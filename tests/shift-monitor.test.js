import test from 'node:test';
import assert from 'node:assert/strict';
import { MorningSimulation } from '../src/simulation.js';
import { createShiftStatusControls, shiftMonitor, SHIFT_MONITOR_FIELDS } from '../src/shift-monitor.js';

test('creator monitor starts at day/time zero, follows pause and resets without changing the simulation', () => {
  const sim = new MorningSimulation({ seed: 29, day: 4 });
  const controls = createShiftStatusControls(() => sim.state);
  assert.equal(new Set(controls.map(control => control.id)).size, 6);
  assert.ok(controls.every(control => control.kind === 'status' && !control.apply && control.group === 'เหตุการณ์ในร้าน'));
  const before = structuredClone(sim.state);
  assert.match(shiftMonitor(sim.state).status, /วันที่ 4 · พร้อมเปิดร้าน/);
  assert.match(shiftMonitor(sim.state).shiftTime, /ผ่านไป 00:00 · ยังไม่เริ่มจับเวลาออเดอร์/);
  assert.match(shiftMonitor(sim.state).chefAction, /รอเริ่มกะ/);
  assert.deepEqual(sim.state, before, 'reading creator information must not mutate the take');
  sim.launch(); sim.update(2); sim.pause();
  const paused = shiftMonitor(sim.state);
  assert.match(paused.status, /พักกะ/);
  assert.match(paused.chefAction, /พักไว้ที่:/);
  sim.update(10);
  assert.deepEqual(shiftMonitor(sim.state), paused, 'elapsed time is the paused simulation clock');
  sim.reset({ day: 5 });
  assert.match(controls.find(control => control.id === 'status').read(), /วันที่ 5 · พร้อมเปิดร้าน/);
  assert.match(controls.find(control => control.id === 'shiftTime').read(), /ผ่านไป 00:00/);
});

test('chef and waiter report their own concurrent orders, deadlines and progress through a real shift', () => {
  const sim = new MorningSimulation({ seed: 29 });
  const controls = createShiftStatusControls(() => sim.state);
  let overlap = false, accepted = false, closing = false;
  sim.launch();
  for (let tick = 0; tick < 2400 && sim.state.status !== 'complete'; tick++) {
    sim.update(.25);
    const state = sim.state, info = shiftMonitor(state);
    for (const control of controls) {
      const value = control.read();
      assert.equal(value, info[control.id]);
      assert.ok(typeof value === 'string' && value.length <= 240, `${control.id} must fit the existing Hosted UI contract`);
      assert.doesNotMatch(value, /undefined|NaN|Infinity/);
    }
    if (state.currentOrder.acceptedAt !== null && !state.currentOrder.outcome) {
      accepted = true;
      assert.match(info.shiftTime, /ออเดอร์เหลือ \d+:\d{2}/);
    }
    if (state.service && state.service.index !== state.index) {
      overlap = true;
      assert.ok(info.currentOrder.startsWith(`${state.index + 1}/${state.orders.length} ·`));
      assert.ok(info.serviceAction.startsWith(`${state.service.index + 1}/${state.orders.length} ·`));
      assert.ok(info.serviceAction.includes(state.service.phase.label));
      assert.match(info.serviceAction, /\d+\.\d\/\d+\.\d วิ · \d+%/);
    }
    if (state.status === 'closing') {
      closing = true;
      assert.match(info.chefAction, /ทำงานครัวครบแล้ว/);
      assert.match(info.shiftResult, /ถึงเป้าหมายแล้ว/);
    }
  }
  assert.equal(sim.state.status, 'complete');
  assert.ok(overlap && accepted && closing, 'the monitor must cover all real work lanes and the ending');
  assert.match(shiftMonitor(sim.state).shiftResult, /เสิร์ฟ 3\/3 จาน · ยกเลิก 0/);
});

test('missed deadlines report cancelled orders and actual delivered total without inventing service', () => {
  const sim = new MorningSimulation({ seed: 29, deadlineScale: .001 });
  sim.launch();
  for (let tick = 0; tick < 2400 && sim.state.status !== 'complete'; tick++) sim.update(.25);
  assert.equal(sim.state.status, 'complete');
  const info = shiftMonitor(sim.state);
  assert.match(info.shiftResult, /เสิร์ฟ 0\/3 จาน · ยกเลิก 3/);
  assert.match(info.shiftResult, /ยังไม่ถึงเป้าหมาย/);
  assert.match(info.serviceAction, /ส่งถึงโต๊ะ 0 จาน/);
  assert.equal(Object.keys(info).length, SHIFT_MONITOR_FIELDS.length);
});

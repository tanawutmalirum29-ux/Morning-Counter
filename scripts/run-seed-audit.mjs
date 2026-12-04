import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MorningSimulation } from '../src/simulation.js';

const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 29];
const scenarios = ['standard', 'rush'].flatMap(difficulty => seeds.map(seed => ({ name: `${difficulty}-${seed}`, seed, difficulty })));
scenarios.push(
  { name: 'blocked-grip-and-path', seed: 29, difficulty: 'standard', gripBlocked: true, pathBlocked: true },
  { name: 'expired-all-orders', seed: 29, difficulty: 'standard', deadlineScale: .02 },
  { name: 'slow-service-queue', seed: 29, difficulty: 'standard', serviceDurationScale: 6 },
  { name: 'pass-wait-expiry', seed: 29, difficulty: 'standard', serviceDurationScale: 20 },
);

const rows = scenarios.map(({ name, ...config }) => {
  const sim = new MorningSimulation(config);
  sim.launch();
  // An uneven frame sequence tests real scheduler boundaries without random QA.
  const frames = [.016, .033, .1, .05, .021, .25];
  let frame = 0;
  while (sim.state.status !== 'complete' && frame < 100000) sim.update(frames[frame++ % frames.length]);
  const s = sim.state;
  const deliveries = s.events.filter(e => e.type === 'order_delivered');
  const passContacts = s.events.filter(e => e.type === 'plate_table_contact');
  const rounded = value => value == null ? null : Number(value.toFixed(6));
  const result = {
    scenario: name, seed: config.seed, difficulty: config.difficulty,
    status: s.status, score: s.score, target: s.target, reachedTarget: s.reachedTarget,
    durationSeconds: rounded(s.time), orders: s.orders.length,
    delivered: s.orders.filter(o => o.deliveredAt !== null).length,
    expired: s.diagnostics.expired, gripRetries: s.diagnostics.gripRetries,
    routeRetries: s.diagnostics.routeRetries, duplicateActions: s.diagnostics.duplicateActions,
    closingHoldSeconds: rounded(s.completedAt - s.closingStartedAt),
    closingStartedAt: rounded(s.closingStartedAt),
    lastServiceFinishedAt: rounded(Math.max(0,...s.services.map(job=>job.completedAt||0))),
    nextOrdersAcceptedBeforePreviousDelivery: s.orders.filter((order,index)=>index>0&&order.acceptedAt!==null&&s.orders[index-1].deliveredAt!==null&&order.acceptedAt<s.orders[index-1].deliveredAt).length,
    services: s.services.map(job=>({orderId:job.orderId,status:job.status,queuedAt:rounded(job.queuedAt),startedAt:rounded(job.startedAt),completedAt:rounded(job.completedAt)})),
    cases: s.orders.map(o => ({
      id: o.id, menu: o.menu, customerId: o.customerId, plateId: o.plateId,
      status: o.status, outcome: o.outcome, score: o.score, components: o.scoreBreakdown,
      acceptedAt: rounded(o.acceptedAt), handoffAt: rounded(o.handoffAt), deliveredAt: rounded(o.deliveredAt),
      deadline: rounded(o.expiresAt), remaining: rounded(o.timer),
      expiredAt: rounded(o.expiredAt), customerClearAt: rounded(o.customerClearAt),
      eggDoneness: rounded(o.finalFood?.eggDoneness),
      toastSides: o.finalFood?.toastSides.map(rounded),
      tomatoCuts: o.finalFood?.tomatoCuts,
    })),
  };
  const failed = [];
  if (s.status !== 'complete') failed.push('shift did not complete');
  if (s.score !== s.orders.reduce((sum, o) => sum + o.score, 0)) failed.push('score did not reconcile');
  if (new Set(deliveries.map(e => e.orderId)).size !== deliveries.length) failed.push('duplicate delivery');
  if (new Set(passContacts.map(e => e.orderId)).size !== passContacts.length) failed.push('duplicate scoring');
  if (s.orders.some(o => o.outcome === 'expired' && o.score !== 0)) failed.push('expired order scored');
  if (s.orders.some(o => o.outcome === 'success' && !(o.deliveredAt > o.handoffAt))) failed.push('undelivered success');
  if (result.closingHoldSeconds !== 3) failed.push('wrong closing hold');
  if (s.services.some(job=>job.status!=='complete'||job.completedAt>s.closingStartedAt)) failed.push('closed before server returned');
  if (s.services.some((job,index)=>index>0&&job.startedAt<s.services[index-1].completedAt)) failed.push('one server serving two plates at once');
  if (config.difficulty==='standard'&&!config.deadlineScale&&!config.serviceDurationScale&&result.nextOrdersAcceptedBeforePreviousDelivery!==2) failed.push('chef waited for previous delivery');
  if (s.diagnostics.callbackErrors.length) failed.push('callback errors');
  if (failed.length) throw new Error(`${name}: ${failed.join(', ')}`);
  return result;
});

const output = {
  game: 'Morning Counter', auditVersion: 4, release: '2.2.0',
  scope: 'Deterministic autonomous simulation only; does not certify browser, rendering, audio, capture, or physical-device performance.',
  command: 'node scripts/run-seed-audit.mjs',
  frameSeconds: [.016, .033, .1, .05, .021, .25],
  results: rows,
};
const headers = ['scenario', 'seed', 'difficulty', 'status', 'score', 'target', 'reachedTarget', 'durationSeconds', 'orders', 'delivered', 'expired', 'gripRetries', 'routeRetries', 'duplicateActions', 'closingHoldSeconds','nextOrdersAcceptedBeforePreviousDelivery','closingStartedAt','lastServiceFinishedAt'];
const csv = [headers.join(','), ...rows.map(row => headers.map(header => row[header]).join(','))].join('\n') + '\n';
const destination = new URL('../docs/verification/', import.meta.url);
await mkdir(destination, { recursive: true });
await writeFile(new URL('v22-seed-audit.json', destination), JSON.stringify(output, null, 2) + '\n');
await writeFile(new URL('v22-seed-audit.csv', destination), csv);
const achieved = rows.filter(r => r.reachedTarget).length;
console.log(`Verified ${rows.length} full shifts: ${achieved} reached the target, ${rows.length - achieved} missed it; no duplicate scoring/delivery.\n${fileURLToPath(destination)}`);

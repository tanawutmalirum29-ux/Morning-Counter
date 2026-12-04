const clamp = value => Math.max(0, Math.min(1, value));
const ease = value => { const t = clamp(value); return t * t * (3 - 2 * t); };
const range = (value, from, to) => clamp((value - from) / (to - from));
const vector = value => Array.isArray(value) ? value : [value.x, value.y, value.z];
const add = (a, b) => a.map((value, i) => value + b[i]);
const subtract = (a, b) => a.map((value, i) => value - b[i]);
const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * ease(t));

function carry(from, to, progress, clearance) {
  const high = Math.max(from[1], to[1]) + clearance;
  const lifted = [from[0], high, from[2]], lowered = [to[0], high, to[2]];
  if (progress < .22) return mix(from, lifted, progress / .22);
  if (progress < .78) return mix(lifted, lowered, range(progress, .22, .78));
  return mix(lowered, to, range(progress, .78, 1));
}

export const BASIL_PLACEMENTS = Object.freeze([.75, .84, .93]);

/** Shared 3D / Canvas motion: pluck one small bundle, then place each real leaf. */
export function sampleBasilBundle(progress, platePosition, basilPosition) {
  const plate = vector(platePosition), basil = vector(basilPosition);
  const homes = [0, 1, 2].map(i => add(basil, [(i - 1) * .024, .015 + i * .012, i % 2 * .02]));
  const targets = [0, 1, 2].map(i => add(plate, [(i - 1) * .025, .0355 + i * .0008, Math.sin(i * 2.4) * .018]));
  const offsets = [0, 1, 2].map(i => [(i - 1) * .006, i * .0012, (i - 1) * .002]);
  const source = add(basil, [0, .027, .010]), stops = targets.map((target, i) => subtract(target, offsets[i]));
  let center = source;
  if (progress >= .65 && progress < .75) center = carry(source, stops[0], range(progress, .65, .75), .075);
  else if (progress >= .75 && progress < .84) center = carry(stops[0], stops[1], range(progress, .75, .84), .035);
  else if (progress >= .84) center = carry(stops[1], stops[2], range(progress, .84, .93), .035);
  const positions = homes.map((home, i) => progress < .65 ? home : progress >= BASIL_PLACEMENTS[i] ? targets[i] : add(center, mix(subtract(home, source), offsets[i], range(progress, .65, .70))));
  return { positions, handContact: add(center, [0, .004, .019]), picked: progress >= .65, placed: BASIL_PLACEMENTS.filter(at => progress >= at).length };
}

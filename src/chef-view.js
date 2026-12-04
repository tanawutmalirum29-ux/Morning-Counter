export const CHEF_SHOULDER_DROP = .24;
export const CHEF_SHOULDER_HALF_WIDTH = .22;
export const CHEF_SHOULDER_SETBACK = .10;

const REACH = .493, MINIMUM_REACH = .17;
const square = value => value * value;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function circleIntersections(a, b, candidates) {
  const dx = b.x - a.x, dz = b.z - a.z, distance = Math.hypot(dx, dz);
  if (distance < 1e-10 || distance > a.radius + b.radius + 1e-9 || distance < Math.abs(a.radius - b.radius) - 1e-9) return;
  const along = (square(a.radius) - square(b.radius) + square(distance)) / (2 * distance);
  const height = Math.sqrt(Math.max(0, square(a.radius) - square(along)));
  const x = a.x + dx * along / distance, z = a.z + dz * along / distance;
  candidates.push({ x: x - dz * height / distance, z: z + dx * height / distance });
  candidates.push({ x: x + dz * height / distance, z: z - dx * height / distance });
}

/** Project the body into the simultaneous reach of the two real arms.
 * The shoulders face this counter independently of where the eyes look.
 * An exact disk/annulus intersection avoids the old alternating corrections:
 * moving outside one wrist's inner radius could repeatedly detach the other.
 */
export function createChefReachFitter() {
  let previous = null;
  return function fit(position, target, grips, { deltaSeconds = 1 / 60, snap = false } = {}) {
    if (snap) previous = null;
    const centers = [];
    for (const name of ['left', 'right']) {
      const grip = grips[name]; if (!grip?.active) continue;
      const side = name === 'left' ? -1 : 1;
      centers.push({ x: grip.wrist.x - side * CHEF_SHOULDER_HALF_WIDTH,
        y: grip.wrist.y + CHEF_SHOULDER_DROP, z: grip.wrist.z - CHEF_SHOULDER_SETBACK });
    }
    if (!centers.length) { previous = { x: position.x, z: position.z }; return position; }
    const lowest = Math.max(...centers.map(center => center.y - REACH * .96));
    const highest = Math.min(...centers.map(center => center.y + REACH * .96));
    position.y = clamp(position.y, lowest, highest);
    const radiusAt = (center, y) => Math.sqrt(Math.max(0, square(REACH) - square(y - center.y)));
    if (centers.length === 2) {
      const [a, b] = centers, distance = Math.hypot(b.x - a.x, b.z - a.z);
      const feasible = y => radiusAt(a, y) + radiusAt(b, y) >= distance;
      if (!feasible(position.y)) {
        let safe = (a.y + b.y) / 2, unsafe = position.y;
        if (feasible(safe)) {
          for (let i = 0; i < 24; i++) { const middle = (safe + unsafe) / 2; if (feasible(middle)) safe = middle; else unsafe = middle; }
          position.y = safe;
        }
      }
    }
    const circles = [];
    for (const center of centers) {
      const dy = position.y - center.y;
      circles.push({ ...center, radius: radiusAt(center, position.y), outer: true });
      if (Math.abs(dy) < MINIMUM_REACH) circles.push({ ...center, radius: Math.sqrt(square(MINIMUM_REACH) - square(dy)), outer: false });
    }
    // Pursue the authored eye position continuously before the exact spatial
    // projection. Otherwise the closest side of a small excluded wrist disk
    // can switch in one frame even though both hands move only millimetres.
    if (previous) {
      const follow = 1 - Math.exp(-Math.max(0, deltaSeconds) / .16);
      position.x = previous.x + (position.x - previous.x) * follow;
      position.z = previous.z + (position.z - previous.z) * follow;
    }
    const candidates = [{ x: position.x, z: position.z }];
    if (previous) candidates.push(previous);
    for (const circle of circles) {
      let dx = position.x - circle.x, dz = position.z - circle.z, distance = Math.hypot(dx, dz);
      if (distance < 1e-9 && previous) { dx = previous.x - circle.x; dz = previous.z - circle.z; distance = Math.hypot(dx, dz); }
      if (distance < 1e-9) { dx = 0; dz = 1; distance = 1; }
      candidates.push({ x: circle.x + dx / distance * circle.radius, z: circle.z + dz / distance * circle.radius });
      if (circle.outer) candidates.push({ x: circle.x, z: circle.z });
    }
    for (let i = 0; i < circles.length; i++) for (let j = i + 1; j < circles.length; j++) circleIntersections(circles[i], circles[j], candidates);
    const valid = (candidate, inner = true) => circles.every(circle => {
      const distance = Math.hypot(candidate.x - circle.x, candidate.z - circle.z);
      return circle.outer ? distance <= circle.radius + 1e-8 : !inner || distance >= circle.radius - 1e-8;
    });
    let best = null, bestCost = Infinity;
    for (const enforceInner of [true, false]) {
      for (const candidate of candidates) {
        if (!valid(candidate, enforceInner)) continue;
        const cost = square(candidate.x - position.x) + square(candidate.z - position.z);
        const previousCost = previous ? square(candidate.x - previous.x) + square(candidate.z - previous.z) : 0;
        const bestPreviousCost = previous && best ? square(best.x - previous.x) + square(best.z - previous.z) : Infinity;
        if (cost < bestCost - 1e-10 || Math.abs(cost - bestCost) < 1e-10 && previousCost < bestPreviousCost) { best = candidate; bestCost = cost; }
      }
      if (best) break;
    }
    if (best) { position.x = best.x; position.z = best.z; }
    previous = { x: position.x, z: position.z };
    return position;
  };
}

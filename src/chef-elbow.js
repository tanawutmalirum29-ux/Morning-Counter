import { Vector3 } from 'three';

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const wrap = angle => Math.atan2(Math.sin(angle), Math.cos(angle));
const UP = new Vector3(0, 1, 0);

// Conservative cross sections of the actual tapered sleeves. Contact is tested
// along the segments, not just at an elbow point above the countertop.
function surfaceClearance(x, y, z, rx, ry, rz) {
  let height = -100;
  if (x + rx > -2.2 && x - rx < 2.2 && z + rz > -.65 && z - rz < .35) height = .95;
  if (x + rx > .255 && x - rx < .825 && z + rz > -.28 && z - rz < .10) height = .975;
  if (x + rx > -1.19 && x - rx < -.81 && z + rz > -.305 && z - rz < .005) height = 1.005;
  if (Math.hypot(x + .35, z + .12) < .144 + Math.max(rx, rz)) height = 1.035;
  return y - ry - height - .0015;
}

function segmentClearance(a, b, radiusA, radiusB) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const length = Math.hypot(dx, dy, dz) || 1;
  const rx = Math.sqrt(Math.max(0, 1 - (dx / length) ** 2));
  const ry = Math.sqrt(Math.max(0, 1 - (dy / length) ** 2));
  const rz = Math.sqrt(Math.max(0, 1 - (dz / length) ** 2));
  let clearance = Infinity;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12, radius = radiusA + (radiusB - radiusA) * t;
    clearance = Math.min(clearance, surfaceClearance(a.x + dx * t, a.y + dy * t, a.z + dz * t, radius * rx, radius * ry, radius * rz));
  }
  return clearance;
}

/** A continuous, anatomical pole for a fixed 28 cm / 25 cm arm.
 * Re-solving the camera during one frame uses the same previous-frame pose;
 * it cannot advance the elbow twice. The return vector is owned by the solver.
 */
export function createChefElbowSolver(side) {
  const direction = new Vector3(), circle = new Vector3(), outside = new Vector3();
  const backward = new Vector3(), reference = new Vector3(), tangent = new Vector3();
  const preferred = new Vector3(), previousPole = new Vector3(), candidate = new Vector3();
  const handForward = new Vector3();
  const bodyCenter = new Vector3(), projectedOutside = new Vector3(), result = new Vector3();
  const last = new Vector3(), frameStart = new Vector3();
  let lastFrame = null, initialized = false, hasFrameStart = false, lastRoute = 0, frameRoute = 0;
  const diagnostics = { clearance: 0, outside: 0, limited: false, fallback: false };

  function solve({ shoulder, bodyShoulder = shoulder, wrist, handQuaternion, lateral,
    curl = 1, kind = 'grip', frame = 0, deltaSeconds = 1 / 60, snap = false }) {
    if (frame !== lastFrame) {
      hasFrameStart = initialized && !snap;
      if (hasFrameStart) frameStart.copy(last);
      frameRoute = lastRoute;
      lastFrame = frame;
    }
    if (snap) hasFrameStart = false;
    direction.copy(wrist).sub(shoulder);
    const distance = Math.max(.04, direction.length()); direction.normalize();
    const along = (.28 ** 2 - .25 ** 2 + distance ** 2) / (2 * distance);
    const bend = Math.sqrt(Math.max(0, .28 ** 2 - along ** 2));
    circle.copy(shoulder).addScaledVector(direction, along);
    outside.copy(lateral).multiplyScalar(side);
    backward.copy(lateral).cross(UP).normalize();
    bodyCenter.copy(bodyShoulder).addScaledVector(outside, -.22);

    // The body supplies an elbow side even when hand-forward is almost parallel
    // to the shoulder/wrist line. That singular pose must not invert the arm.
    reference.copy(outside).multiplyScalar(.75).addScaledVector(UP, .20).addScaledVector(backward, .50);
    reference.addScaledVector(direction, -reference.dot(direction));
    if (reference.lengthSq() < 1e-6) {
      reference.copy(UP).addScaledVector(direction, -direction.y);
      if (reference.lengthSq() < 1e-6) reference.copy(backward).addScaledVector(direction, -backward.dot(direction));
    }
    reference.normalize(); tangent.crossVectors(direction, reference).normalize();
    projectedOutside.copy(outside).addScaledVector(direction, -outside.dot(direction));
    const amount = clamp(curl, 0, 1), weight = amount * amount * (3 - 2 * amount);
    // Follow the working wrist while retaining a strong outward anatomical
    // preference. A pure hand-forward pole can fold both elbows inward.
    handForward.set(0, 0, 1).applyQuaternion(handQuaternion);
    preferred.copy(handForward).multiplyScalar(-weight)
      .addScaledVector(outside, .85)
      .addScaledVector(UP, .20 * (1 - weight))
      .addScaledVector(backward, .50 * (1 - weight) + .15 * weight);
    preferred.addScaledVector(direction, -preferred.dot(direction));
    if (preferred.lengthSq() < 1e-8) preferred.copy(reference);
    preferred.normalize();
    const desiredAngle = Math.atan2(preferred.dot(tangent), preferred.dot(reference));
    let previousAngle = desiredAngle;
    diagnostics.limited = false; diagnostics.fallback = false;
    if (hasFrameStart && bend > .002) {
      previousPole.copy(frameStart).sub(circle); previousPole.addScaledVector(direction, -previousPole.dot(direction));
      if (previousPole.lengthSq() > 1e-8) {
        previousPole.normalize(); previousAngle = Math.atan2(previousPole.dot(tangent), previousPole.dot(reference));
      }
    }
    // Each elbow remains on its own side of the torso. Clamp only to what this
    // fixed-length circle can reach, including a one-handed cross-body reach.
    const sideBase = circle.clone().sub(bodyCenter).dot(outside);
    const available = bend * projectedOutside.length();
    const minimumSide = Math.min(-.10 + .155 * weight, sideBase + available - .001);
    const pointAt = theta => candidate.copy(circle).addScaledVector(reference, Math.cos(theta) * bend).addScaledVector(tangent, Math.sin(theta) * bend);
    let measuredClearance = 0, measuredOutside = 0;
    const scoreAt = theta => {
      const elbow = pointAt(theta);
      const sideClearance = (elbow.x - bodyCenter.x) * outside.x + (elbow.y - bodyCenter.y) * outside.y + (elbow.z - bodyCenter.z) * outside.z - minimumSide;
      const clearance = Math.min(segmentClearance(elbow, shoulder, .037, .051), segmentClearance(wrist, elbow, .025, .038), surfaceClearance(elbow.x, elbow.y, elbow.z, .038, .038, .038));
      // A smooth elbow guide must not lag behind a turning held tool so far
      // that the wrist folds backwards. Ease this anatomical bound in with
      // closure, leaving a relaxed open hand free to turn during the reach.
      const forwardDot = (wrist.x - elbow.x) * handForward.x + (wrist.y - elbow.y) * handForward.y + (wrist.z - elbow.z) * handForward.z;
      const wristClearance = forwardDot - (-.25 + (.25 + .25 * Math.cos(88 * Math.PI / 180)) * weight);
      measuredClearance = clearance; measuredOutside = sideClearance;
      return Math.min(clearance, sideClearance, wristClearance);
    };
    const nearestSafe = target => {
      const initial = scoreAt(target); if (initial >= 0) return target;
      let bestAngle = target, bestScore = initial, bestCost = Infinity, found = false;
      const consider = theta => {
        const check = scoreAt(theta), cost = Math.abs(wrap(theta - target));
        if (check >= 0 && cost < bestCost) { bestAngle = theta; bestCost = cost; found = true; }
        else if (!found && check > bestScore) { bestAngle = theta; bestScore = check; }
      };
      // First resolve tiny changes to the previous boundary. A coarse global
      // grid alone can miss a narrow safe arc and jump to the other side.
      for (let i = 1; i <= 32; i++) { consider(target + i * .004); consider(target - i * .004); }
      consider(previousAngle);
      for (let i = 0; i < 72; i++) consider(-Math.PI + i * Math.PI / 36);
      if (!found) { diagnostics.fallback = true; return bestAngle; }
      let safe = bestAngle, unsafe = bestAngle + wrap(target - bestAngle);
      for (let i = 0; i < 12; i++) {
        const middle = (safe + unsafe) / 2;
        if (scoreAt(middle) >= 0) safe = middle; else unsafe = middle;
      }
      return safe;
    };
    const arcClear = (from, turn) => {
      const samples = Math.max(2, Math.ceil(Math.abs(turn) / .08));
      for (let i = 1; i <= samples; i++) if (scoreAt(from + turn * i / samples) < -1e-9) return false;
      return true;
    };
    const goal = nearestSafe(desiredAngle);
    let angle = goal, route = 0;
    if (hasFrameStart && bend > .002) {
      const start = nearestSafe(previousAngle), short = wrap(goal - start);
      const long = short >= 0 ? short - 2 * Math.PI : short + 2 * Math.PI;
      let turn = short;
      if (frameRoute && Math.sign(short) !== frameRoute && arcClear(start, long)) turn = long;
      else if (!arcClear(start, short) && arcClear(start, long)) turn = long;
      route = Math.sign(turn);
      const maxTurn = 7 * clamp(deltaSeconds, 0, .10), requested = clamp(turn, -maxTurn, maxTurn);
      let safeTurn = requested;
      if (!arcClear(start, requested)) {
        let safe = 0, unsafe = requested;
        for (let i = 0; i < 12; i++) {
          const middle = (safe + unsafe) / 2;
          if (arcClear(start, middle)) safe = middle; else unsafe = middle;
        }
        safeTurn = safe;
      }
      angle = start + safeTurn;
      diagnostics.limited = Math.abs(turn) > maxTurn + 1e-8;
      if (Math.abs(turn) <= maxTurn + 1e-8) route = 0;
    }
    lastRoute = route;
    scoreAt(angle);
    diagnostics.clearance = measuredClearance; diagnostics.outside = measuredOutside;
    result.copy(pointAt(angle)); last.copy(result); initialized = true;
    return result;
  }
  return { solve, diagnostics };
}

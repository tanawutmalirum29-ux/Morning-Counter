import { Quaternion, Vector3 } from 'three';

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
  const lastPole = new Vector3(), lastDirection = new Vector3();
  const frameStartPole = new Vector3(), frameStartDirection = new Vector3(), transport = new Quaternion();
  let lastFrame = null, initialized = false, hasFrameStart = false, lastRoute = 0, frameRoute = 0;
  const diagnostics = { clearance: 0, outside: 0, height: 0, plane: 0, wrist: 0, limited: false, fallback: false };

  function solve({ shoulder, bodyShoulder = shoulder, wrist, handQuaternion, lateral,
    curl = 1, kind = 'grip', frame = 0, deltaSeconds = 1 / 60, snap = false }) {
    if (frame !== lastFrame) {
      hasFrameStart = initialized && !snap;
      if (hasFrameStart) { frameStartPole.copy(lastPole); frameStartDirection.copy(lastDirection); }
      frameRoute = lastRoute;
      lastFrame = frame;
    }
    if (snap) hasFrameStart = false;
    direction.copy(wrist).sub(shoulder);
    const distance = Math.max(.030001, direction.length()); direction.normalize();
    const along = (.28 ** 2 - .25 ** 2 + distance ** 2) / (2 * distance);
    const bend = Math.sqrt(Math.max(0, .28 ** 2 - along ** 2));
    circle.copy(shoulder).addScaledVector(direction, along);
    outside.copy(lateral).multiplyScalar(side);
    backward.copy(lateral).cross(UP).normalize();
    bodyCenter.copy(bodyShoulder).addScaledVector(outside, -.22);

    // The body supplies an elbow side even when hand-forward is almost parallel
    // to the shoulder/wrist line. That singular pose must not invert the arm.
    reference.copy(outside).multiplyScalar(.70).addScaledVector(UP, -.65).addScaledVector(backward, .35);
    reference.addScaledVector(direction, -reference.dot(direction));
    if (reference.lengthSq() < 1e-6) {
      reference.copy(UP).addScaledVector(direction, -direction.y);
      if (reference.lengthSq() < 1e-6) reference.copy(backward).addScaledVector(direction, -backward.dot(direction));
    }
    reference.normalize(); tangent.crossVectors(direction, reference).normalize();
    projectedOutside.copy(outside).addScaledVector(direction, -outside.dot(direction));
    // The open spring of the tongs is already a loaded grip at .87 closure.
    // Its physical wrist constraint is the same as a fully closed utensil.
    const amount = clamp(curl / (kind === 'tongs' ? .87 : 1), 0, 1), weight = amount * amount * (3 - 2 * amount);
    // The humerus follows the body, not the palm. Pronation is rotation about
    // the forearm and must not orbit the elbow around the shoulder/wrist line.
    // A low outward pole lets the upper arm hang while the forearm approaches
    // the work. Clearance then raises it only as much as the counter requires.
    handForward.set(0, 0, 1).applyQuaternion(handQuaternion);
    preferred.copy(outside).multiplyScalar(.70).addScaledVector(UP, -.65).addScaledVector(backward, .35)
      .addScaledVector(handForward, -1.25 * (.35 + .65 * weight));
    preferred.addScaledVector(direction, -preferred.dot(direction));
    if (preferred.lengthSq() < 1e-8) preferred.copy(reference);
    preferred.normalize();
    const desiredAngle = Math.atan2(preferred.dot(tangent), preferred.dot(reference));
    let previousAngle = desiredAngle;
    diagnostics.limited = false; diagnostics.fallback = false;
    if (hasFrameStart && bend > .002) {
      // Transport the hinge plane with the moving shoulder/wrist axis. A
      // previous WORLD elbow projected onto the new circle incorrectly turns
      // torso translation into a swivel: rapid reaches could drive it away
      // from the goal faster than its angular speed limit could recover.
      transport.setFromUnitVectors(frameStartDirection, direction);
      previousPole.copy(frameStartPole).applyQuaternion(transport);
      previousPole.addScaledVector(direction, -previousPole.dot(direction));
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
    // Counter work must not compensate for a twisted hand by raising the
    // elbow above its shoulder. A genuinely raised wrist can lift the arm.
    const highestElbow = shoulder.y - .012 + Math.max(0, wrist.y - shoulder.y) * .75;
    let measuredClearance = 0, measuredOutside = 0, measuredHeight = 0, measuredPlane = 0, measuredWrist = 0;
    const scoreAt = theta => {
      const elbow = pointAt(theta);
      const sideClearance = (elbow.x - bodyCenter.x) * outside.x + (elbow.y - bodyCenter.y) * outside.y + (elbow.z - bodyCenter.z) * outside.z - minimumSide;
      const clearance = Math.min(segmentClearance(elbow, shoulder, .037, .051), segmentClearance(wrist, elbow, .025, .038), surfaceClearance(elbow.x, elbow.y, elbow.z, .038, .038, .038));
      // A smooth elbow guide must not lag behind a turning held tool so far
      // that the wrist folds backwards. Ease this anatomical bound in with
      // closure, leaving a relaxed open hand free to turn during the reach.
      const forwardDot = (wrist.x - elbow.x) * handForward.x + (wrist.y - elbow.y) * handForward.y + (wrist.z - elbow.z) * handForward.z;
      const wristClearance = forwardDot - (-.25 + (.25 + .25 * Math.cos(88 * Math.PI / 180)) * weight);
      const heightClearance = highestElbow - elbow.y;
      // The body pole prefers an outward/downward bend, but it is a posture
      // objective rather than an invisible obstacle. A cross-body tool reach
      // can legitimately bring the elbow inward while keeping a neutral wrist.
      const planeClearance = Math.min(circle.y - elbow.y, Math.cos(theta) * bend);
      measuredClearance = clearance; measuredOutside = sideClearance; measuredHeight = heightClearance; measuredPlane = planeClearance; measuredWrist = wristClearance;
      return Math.min(clearance, wristClearance, heightClearance);
    };
    const nearestSafe = (target, evaluate = scoreAt) => {
      const initial = evaluate(target); if (initial >= 0) return target;
      let bestAngle = target, bestScore = initial, bestCost = Infinity, found = false;
      const consider = theta => {
        const check = evaluate(theta), cost = Math.abs(wrap(theta - target));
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
        if (evaluate(middle) >= 0) safe = middle; else unsafe = middle;
      }
      return safe;
    };
    const spatialScoreAt = theta => { scoreAt(theta); return Math.min(measuredClearance, measuredHeight); };
    const arcClear = (from, turn) => {
      const samples = Math.max(2, Math.ceil(Math.abs(turn) / .08));
      for (let i = 1; i <= samples; i++) if (spatialScoreAt(from + turn * i / samples) < -1e-9) return false;
      return true;
    };
    const goal = nearestSafe(desiredAngle);
    let angle = goal, route = 0;
    if (hasFrameStart && bend > .002) {
      // A changing contact limit must never teleport the start of a frame to
      // another safe arc. Search only the angular distance the arm can travel
      // this frame, including when yesterday's point is just outside a bound.
      const start = previousAngle, short = wrap(goal - start);
      const long = short >= 0 ? short - 2 * Math.PI : short + 2 * Math.PI;
      let turn = short;
      if (frameRoute && Math.sign(short) !== frameRoute && arcClear(start, long)) turn = long;
      else if (!arcClear(start, short) && arcClear(start, long)) turn = long;
      route = Math.sign(turn);
      const maxTurn = 7 * clamp(deltaSeconds, 0, .10), requested = clamp(turn, -maxTurn, maxTurn);
      // A wrist/torso preference describes the destination, not an obstacle.
      // Treating a temporary wrist bend as a blocked route made the old
      // maximum-minimum search stop forever on the wrong side of its circle.
      // Travel towards the anatomical goal while respecting the real sleeve
      // clearance and shoulder height at every intermediate point.
      let bestAngle = start + requested, bestScore = spatialScoreAt(bestAngle), bestCost = bestScore >= 0 ? 0 : Infinity;
      for (let i = 0; i <= 32; i++) {
        const trial = start - maxTurn + 2 * maxTurn * i / 32, score = spatialScoreAt(trial), cost = Math.abs(trial - start - requested);
        if ((score >= 0 && cost < bestCost) || (bestCost === Infinity && score > bestScore)) {
          bestAngle = trial; bestScore = score; if (score >= 0) bestCost = cost;
        }
      }
      angle = bestAngle;
      if (bestScore < -1e-8) diagnostics.fallback = true;
      diagnostics.limited = Math.abs(turn) > maxTurn + 1e-8;
      if (Math.abs(turn) <= maxTurn + 1e-8) route = 0;
    }
    lastRoute = route;
    scoreAt(angle);
    // Worktop contact is a hard spatial limit even while the authored wrist
    // moves quickly. Correct only the smallest necessary collision angle;
    // never use a wrist/torso preference to jump to another elbow branch.
    if (Math.min(measuredClearance, measuredHeight) < -1e-8) {
      angle = nearestSafe(angle, theta => { scoreAt(theta); return Math.min(measuredClearance, measuredHeight); });
      scoreAt(angle);
    }
    diagnostics.clearance = measuredClearance; diagnostics.outside = measuredOutside;
    diagnostics.height = measuredHeight; diagnostics.plane = measuredPlane; diagnostics.wrist = measuredWrist;
    diagnostics.goalAngle = goal; diagnostics.angle = angle; diagnostics.previousAngle = previousAngle;
    result.copy(pointAt(angle)); lastPole.copy(result).sub(circle).normalize(); lastDirection.copy(direction); initialized = true;
    return result;
  }
  return { solve, diagnostics };
}

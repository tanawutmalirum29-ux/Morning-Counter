import * as THREE from 'three';
import { createChefHand } from './hand-rig.js';
import { createChefElbowSolver } from './chef-elbow.js';
import { GRIP_FITS } from './hand-grips.js';
import { CHEF_SHOULDER_DROP, CHEF_SHOULDER_HALF_WIDTH, CHEF_SHOULDER_SETBACK } from './chef-view.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Y = V(0, 1, 0);
const point = p => p?.isVector3 ? p.clone() : V(...p);
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const mat = (color, roughness = .55, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
function mesh(geometry, material, position = null, parent = null) { const o = new THREE.Mesh(geometry, material); o.castShadow = true; o.receiveShadow = true; if (position) o.position.copy(point(position)); if (parent) parent.add(o); return o; }
function cylinder(r1, r2, h, material, position, parent, segments = 24) { return mesh(new THREE.CylinderGeometry(r1, r2, h, segments), material, position, parent); }
function ellipsoid(radius, scale, material, position, parent, detail = 20) { const o = mesh(new THREE.SphereGeometry(radius, detail, Math.max(8, Math.floor(detail * .65))), material, position, parent); o.scale.set(...scale); return o; }

// Tailored, rounded sleeve sections rather than two straight cones. The mesh
// retains a unit bone length, so posing it never changes the length of an arm.
function sleeveGeometry(profile) {
  const vertices = [], colors = [], indices = [], segments = 24;
  for (let row = 0; row < profile.length; row++) {
    const [t, radius] = profile[row];
    for (let j = 0; j <= segments; j++) {
      const angle = j / segments * Math.PI * 2;
      const fold = 1 - .018 * Math.sin(angle * 5 + t * 8) ** 2 * Math.sin(Math.PI * t) ** 2;
      vertices.push(Math.cos(angle) * radius * fold, t - .5, Math.sin(angle) * radius * fold * .94);
      const shade = .96 + .04 * Math.cos(angle * 5 + t * 8) ** 2;
      colors.push(shade, shade, shade);
      if (row && j) {
        const a = (row - 1) * (segments + 1) + j - 1, b = row * (segments + 1) + j - 1;
        indices.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
  }
  for (const row of [0, profile.length - 1]) {
    const center = vertices.length / 3; vertices.push(0, profile[row][0] - .5, 0); colors.push(1, 1, 1);
    for (let j = 0; j < segments; j++) {
      const a = row * (segments + 1) + j;
      indices.push(center, ...(row ? [a + 1, a] : [a, a + 1]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  return geometry;
}

// A soft elliptical wrist follows both the radius/ulna direction and the hand
// heel. Begin the curve inside the palm so its tangents turn in one direction;
// the old short S-curve folded its inner skin even at a moderate wrist angle.
function wristBridgeGeometry() {
  const rows = 13, segments = 24, indices = [];
  for (let row = 1; row < rows; row++) for (let j = 0; j < segments; j++) {
    const a = (row - 1) * (segments + 1) + j, b = row * (segments + 1) + j;
    indices.push(a, a + 1, b, a + 1, b + 1, b);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * (segments + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(indices);
  geometry.userData = { rows, segments };
  return geometry;
}

export function createChefArm(side) {
  const group = new THREE.Group(); group.name = side < 0 ? 'Chef left arm' : 'Chef right arm';
  const linen = mat('#c3b99b', .94, { vertexColors: true }), cuffMaterial = mat('#e3dac3', .92), skin = mat('#b98768', .64);
  const upper = mesh(sleeveGeometry([[0, .036], [.07, .037], [.20, .039], [.40, .042], [.63, .046], [.83, .049], [.96, .050], [1, .049]]), linen, null, group);
  const lower = mesh(sleeveGeometry([[.19, .0268], [.24, .0276], [.38, .0295], [.56, .0317], [.73, .0342], [.89, .036], [1, .0365]]), linen, null, group);
  upper.name = 'Chef upper arm · 28 cm'; lower.name = 'Chef forearm · 25 cm';
  const elbowJoint = ellipsoid(.037, [1, .98, .96], mat('#c3b99b', .94), null, group, 24);
  const cuff = cylinder(.0285, .0268, .032, cuffMaterial, null, group, 24); cuff.scale.z = .90;
  const wristSkin = mesh(wristBridgeGeometry(), skin, null, group); wristSkin.frustumCulled = false;
  const seam = cylinder(.0287, .0287, .0015, mat('#aaa087', .96), null, group, 24); seam.scale.z = .90;
  elbowJoint.name = 'Soft sleeve elbow'; cuff.name = 'Rounded chef cuff'; wristSkin.name = 'Continuous wrist transition'; seam.name = 'Cuff stitching';
  const hand = createChefHand(side);
  for (const [pose, fit] of Object.entries(GRIP_FITS)) hand.userData.configurePose(pose, fit);
  const elbowSolver = createChefElbowSolver(side);
  group.add(hand);
  const lastElbow = V(), handBack = V(), radial = V(), dorsal = V(), direction = V(), basis = new THREE.Matrix4();
  const bridgeStart = V(), bridgeEnd = V(), controlA = V(), controlB = V(), center = V(), tangent = V(), bridgeX = V(), bridgeY = V();
  const placedQ = new THREE.Quaternion(), wristSwing = new THREE.Quaternion(), frameSwing = new THREE.Quaternion(), handForward = V(), forearmForward = V(), swingAxis = V();
  const between = (m, a, b) => { const d = b.clone().sub(a); m.position.copy(a).lerp(b, .5); m.quaternion.setFromUnitVectors(Y, d.clone().normalize()); m.scale.set(1, d.length(), 1); };
  const place = (wrist, quaternion, kind, curl = 1, options = {}, freeCurl = curl, thumbCurl = curl) => {
    hand.position.copy(wrist); hand.quaternion.copy(quaternion); hand.userData.pose(kind, curl, freeCurl, thumbCurl);
    const camera = options.cameraPosition ? point(options.cameraPosition) : V(wrist.x, 1.64, 1.10);
    // Looking down at a nearby tool turns the head, not the entire torso. The
    // chef remains square to this counter, including when gaze crosses the
    // vertical camera axis. Deriving shoulders from gaze inverted them there.
    const lateral = V(1, 0, 0);
    // Reach is solved as a real 28 cm / 25 cm chain. Leaning moves the shoulder;
    // it never stretches the sleeve to the camera after the IK has been solved.
    const bodyShoulder = camera.clone().addScaledVector(lateral, side * CHEF_SHOULDER_HALF_WIDTH).add(V(0, -CHEF_SHOULDER_DROP, CHEF_SHOULDER_SETBACK));
    const toShoulder = bodyShoulder.clone().sub(wrist);
    // Only the temporary, pre-camera-fit solve can need a reach correction.
    // A 12 cm inner clamp used to move the shoulder during close approaches
    // and could reverse the bend circle while the hand was still continuous.
    const shoulder = wrist.clone().addScaledVector(toShoulder.normalize(), clamp(wrist.distanceTo(bodyShoulder), .0301, .495));
    const upperLength = .28, foreLength = .25;
    const elbow = elbowSolver.solve({ shoulder, bodyShoulder, wrist, handQuaternion: quaternion, lateral, curl, kind, frame: options.frame, deltaSeconds: options.deltaSeconds, snap: options.snap || !group.visible });
    lastElbow.copy(elbow);
    // Contact choreography explicitly grants this freedom only before touch
    // or after every loaded pad has released. Closure alone is insufficient:
    // a relaxed tong grip or a still-opposed thumb may remain load-bearing.
    placedQ.copy(quaternion);
    handForward.set(0, 0, 1).applyQuaternion(quaternion); forearmForward.copy(wrist).sub(elbow).normalize();
    const authoredWristAngle = handForward.angleTo(forearmForward), freedom = clamp(options.wristFreedom || 0);
    const wristCorrection = Math.max(0, authoredWristAngle - 50 * Math.PI / 180) * freedom;
    if (wristCorrection > 1e-8) {
      swingAxis.crossVectors(handForward, forearmForward);
      if (swingAxis.lengthSq() < 1e-10) swingAxis.set(1, 0, 0).applyQuaternion(quaternion);
      wristSwing.setFromAxisAngle(swingAxis.normalize(), wristCorrection);
      placedQ.premultiply(wristSwing);
    }
    hand.quaternion.copy(placedQ);
    between(upper, elbow, shoulder); between(lower, wrist, elbow); elbowJoint.position.copy(elbow); elbowJoint.quaternion.copy(upper.quaternion);
    group.userData.joints = { shoulder: shoulder.toArray(), bodyShoulder: bodyShoulder.toArray(), elbow: elbow.toArray(), wrist: wrist.toArray(), upperLength, foreLength, reachDeficit: Math.max(0, wrist.distanceTo(bodyShoulder) - .495), handQuaternion: placedQ.toArray(), wristAngle: authoredWristAngle - wristCorrection, wristCorrection, wristFreedom: freedom, curl, freeCurl, thumbCurl, pose: kind, diagnostics: { ...elbowSolver.diagnostics } };
    const axis = elbow.clone().sub(wrist).normalize();
    // Pronation rotates the forearm/cuff around its own axis. It does not move
    // the elbow pole and is independent of flexion at the elbow hinge.
    handBack.set(0, 0, -1).applyQuaternion(placedQ);
    // Parallel transport preserves axial roll across wrist flexion. Simply
    // projecting the thumb-side axis collapses when that axis meets the arm,
    // making the cuff spin through 180 degrees at an otherwise smooth bend.
    frameSwing.setFromUnitVectors(handBack, axis);
    radial.set(1, 0, 0).applyQuaternion(placedQ).applyQuaternion(frameSwing);
    radial.normalize(); dorsal.crossVectors(radial, axis).normalize();
    basis.makeBasis(radial, axis, dorsal); lower.quaternion.setFromRotationMatrix(basis);
    cuff.position.copy(wrist).addScaledVector(axis, .059); cuff.quaternion.copy(lower.quaternion);
    seam.position.copy(cuff.position).addScaledVector(axis, .012); seam.quaternion.copy(cuff.quaternion);

    // The hidden first ring lies within the broad palm, not beyond its heel.
    // Both control points then follow the anatomical hinge in one direction,
    // keeping the inner surface open while the hand flexes or deviates.
    bridgeStart.copy(wrist).addScaledVector(handBack, -.035);
    bridgeEnd.copy(wrist).addScaledVector(axis, .073);
    controlA.copy(wrist);
    controlB.copy(bridgeEnd).addScaledVector(axis, -.045);
    const geometry = wristSkin.geometry, position = geometry.attributes.position, { rows, segments } = geometry.userData;
    for (let row = 0; row < rows; row++) {
      const t = row / (rows - 1), u = 1 - t;
      center.copy(bridgeStart).multiplyScalar(u ** 3).addScaledVector(controlA, 3 * u * u * t).addScaledVector(controlB, 3 * u * t * t).addScaledVector(bridgeEnd, t ** 3);
      tangent.copy(controlA).sub(bridgeStart).multiplyScalar(3 * u * u).addScaledVector(direction.copy(controlB).sub(controlA), 6 * u * t).addScaledVector(direction.copy(bridgeEnd).sub(controlB), 3 * t * t).normalize();
      frameSwing.setFromUnitVectors(handBack, tangent);
      bridgeX.set(1, 0, 0).applyQuaternion(placedQ).applyQuaternion(frameSwing);
      bridgeX.normalize(); bridgeY.crossVectors(tangent, bridgeX).normalize();
      const width = .022 + .002 * t, depth = .013 + .0075 * t;
      for (let j = 0; j <= segments; j++) {
        const angle = j / segments * Math.PI * 2;
        direction.copy(center).addScaledVector(bridgeX, Math.cos(angle) * width).addScaledVector(bridgeY, Math.sin(angle) * depth);
        position.setXYZ(row * (segments + 1) + j, direction.x, direction.y, direction.z);
      }
    }
    position.needsUpdate = true; geometry.computeVertexNormals();
    // The duplicated ring endpoints need the same normal: otherwise a narrow
    // lighting seam travels along the wrist as the forearm turns.
    const normals = geometry.attributes.normal;
    for (let row = 0; row < rows; row++) {
      const first = row * (segments + 1), last = first + segments;
      direction.fromBufferAttribute(normals, first).add(center.fromBufferAttribute(normals, last)).normalize();
      normals.setXYZ(first, direction.x, direction.y, direction.z);
      normals.setXYZ(last, direction.x, direction.y, direction.z);
    }
    normals.needsUpdate = true;
  };
  return { group, hand, place, elbow: lastElbow };
}

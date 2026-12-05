import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { sampleBasilBundle, BASIL_PLACEMENTS } from './ingredient-motion.js';
import { createChefArm } from './chef-arm.js';
import { UPRIGHT_GRIP_Q, TOOL_GRIP_Q, GRIP_FITS, KNOB_GRIP_Q, KNOB_CONTACT, BUTTER_GRIP_Q, BUTTER_CONTACT, BREAD_GRIP_Q, BREAD_ASSEMBLY_Q, PEPPER_CAP_Q, PEPPER_CAP_CONTACT, plateHandQ, plateContact } from './hand-grips.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const smooth = n => { n = clamp(n); return n * n * (3 - 2 * n); };
const range = (p, a, b) => clamp((p - a) / (b - a));
const closeGrip = t => smooth(range(t, .70, 1));
const orientReach = t => smooth(range(t, .05, .72));
const lerp = (a, b, t) => a.clone().lerp(b, smooth(t));
const Y = V(0, 1, 0), Z = V(0, 0, 1), IDENTITY = new THREE.Quaternion();
const qEuler = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const point = p => p?.isVector3 ? p.clone() : V(...p);
const mat = (color, roughness = .55, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
const BOWL_BASE_Y = .9504;

export const KITCHEN_ANCHORS = Object.freeze({
  pan: [-.35, 1.005, -.12], grill: [-1, 1.005, -.15], board: [.50, .975, -.10],
  grillLeft: [-1.064, 1.005, -.15], grillRight: [-.936, 1.005, -.15], toastStaging: [.725, .9755, -.10],
  plate: [.48, .977, .02], pass: [1.45, .952, -.38],
  oil: [-.08, .947, -.48], salt: [.15, .949, -.48], pepper: [.33, .95, -.48],
  bread: [-1.48, .9775, -.43], egg: [-.76, .9855, -.48], butter: [-.43, .977, -.48],
  cheese: [.62, .96475, -.49], tomato: [.96, .9875, -.47], basil: [1.23, 1.08, -.49],
  turner: [.20, .9623, .10], knife: [.84, .9595, .10], tongs: [-.98, .967, .04],
  shells: [-1.10, .985, -.53], sparePlates: [1.79, .952, .07],
});

export function oilSweepPoint(menu, progress) {
  const u = smooth(range(progress, .46, .66)), pan = menu === 'egg';
  return point(pan ? KITCHEN_ANCHORS.pan : KITCHEN_ANCHORS.grill).add(V((u * 2 - 1) * (pan ? .090 : .108), pan ? -.003 : 0, Math.sin(u * Math.PI * 4) * (pan ? .065 : .080)));
}

function mesh(geometry, material, position = null, parent = null) {
  const o = new THREE.Mesh(geometry, material); o.castShadow = true; o.receiveShadow = true;
  if (position) o.position.copy(point(position)); if (parent) parent.add(o); return o;
}
function box(w, h, d, material, radius = .006, position, parent) {
  return mesh(new RoundedBoxGeometry(w, h, d, 3, Math.min(radius, w / 2, h / 2, d / 2)), material, position, parent);
}
function cylinder(r1, r2, h, material, position, parent, segments = 24) {
  return mesh(new THREE.CylinderGeometry(r1, r2, h, segments), material, position, parent);
}
function ellipsoid(radius, scale, material, position, parent, detail = 20) {
  const o = mesh(new THREE.SphereGeometry(radius, detail, Math.max(10, detail / 2)), material, position, parent);
  o.scale.copy(point(scale)); return o;
}
function lathe(profile, material, segments = 40) {
  return mesh(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), segments), material);
}
function tube(points, radius, material, parent) {
  const curve = new THREE.CatmullRomCurve3(points.map(point));
  return mesh(new THREE.TubeGeometry(curve, Math.max(12, points.length * 5), radius, 6, false), material, null, parent);
}
function texturedLabel(text, sub, background = '#eee7d5', ink = '#344b36') {
  if (typeof document === 'undefined') return mat(background, .84);
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 192;
  const c = canvas.getContext('2d'); c.fillStyle = background; c.fillRect(0, 0, 256, 192);
  c.strokeStyle = ink; c.lineWidth = 2; c.strokeRect(12, 12, 232, 168);
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ink;
  c.font = '600 32px Georgia, serif'; c.fillText(text, 128, 82, 224);
  c.font = '16px sans-serif'; c.fillText(sub, 128, 123, 215);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  return mat('#ffffff', .75, { map: texture });
}
function tag(group, text, sub, position, size = [.068, .05], background, ink) {
  const o = mesh(new THREE.PlaneGeometry(...size), texturedLabel(text, sub, background, ink), position, group);
  o.castShadow = false; return o;
}
function seeded(seed = 19) { let x = seed; return () => { x = Math.imul(1664525, x) + 1013904223; return (x >>> 0) / 4294967296; }; }
function moveArc(a, b, t, height = .09) { const eased = smooth(t), p = a.clone().lerp(b, eased); p.y += Math.sin(eased * Math.PI) * height; return p; }
function cruiseEase(t) {
  t = clamp(t); const ramp = .18, speed = 1 / (1 - ramp);
  if (t < ramp) return speed * (t - ramp * Math.sin(Math.PI * t / ramp) / Math.PI) / 2;
  if (t > 1 - ramp) return 1 - cruiseEase(1 - t);
  return speed * (t - ramp / 2);
}
// Hands clear the front edge before entering or leaving the worktop. A diagonal
// rest-to-contact line previously sent the fingers straight through the counter.
function benchReach(a, b, t) {
  const ceiling = Math.max(a.y, b.y, 1.25);
  const first = a.clone().add(V(0, .34, 0)), last = b.clone().add(V(0, .15, .20));
  first.y = Math.min(first.y, ceiling); last.y = Math.min(last.y, ceiling);
  const curve = new THREE.CubicBezierCurve3(a, first, last, b);
  curve.arcLengthDivisions = 32;
  return curve.getPointAt(cruiseEase(t));
}
function benchWithdraw(a, b, t) {
  return benchReach(b.clone().setX(a.x), a, 1 - clamp(t));
}
function plateApproach(which, rest, target, t) {
  // Form the pinch outside the plate, then enter from its side. A descending
  // curled index cannot pass through a raised rim to reach its underside.
  const outside = target.clone().add(plateContact(which === 'left' ? -1 : 1).setY(0).normalize().multiplyScalar(.035));
  return t < .82 ? benchReach(rest, outside, range(t, 0, .82)) : lerp(outside, target, range(t, .82, 1));
}
// A held ingredient first leaves its dish vertically, crosses at clearance,
// then lowers. Both ends have zero velocity; changing stations never drags a
// ingredient or hand through the lip of its container.
function carryPath(a, b, t, clearance = .09) {
  t = clamp(t); const high = Math.max(a.y, b.y) + clearance;
  const lift = a.clone().setY(high), lower = b.clone().setY(high);
  if (t < .22) return lerp(a, lift, t / .22);
  if (t < .78) return lerp(lift, lower, range(t, .22, .78));
  return lerp(lower, b, range(t, .78, 1));
}
function setTransform(o, position, quaternion = IDENTITY) { o.position.copy(position); o.quaternion.copy(quaternion); o.scale.set(1, 1, 1); }

// The fixed pantry fittings share materials and draw calls. Moving stock and
// tools keep their own object identities for carrying and contact validation.
function batchFixedMeshes(group, preserved) {
  const keep = new Set(); preserved.traverse(o => keep.add(o));
  group.updateMatrixWorld(true);
  const batches = new Map(), inverse = group.matrixWorld.clone().invert();
  group.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || keep.has(o) || Array.isArray(o.material)) return;
    const m = o.material;
    const key = JSON.stringify([m.type, m.color?.getHex(), m.roughness, m.metalness, m.opacity, m.transparent, m.side, m.depthWrite, m.vertexColors, m.map?.uuid, o.castShadow, o.receiveShadow]);
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(o);
  });
  for (const objects of batches.values()) {
    if (objects.length < 2) continue;
    const geometries = objects.map(o => {
      const geometry = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geometry.applyMatrix4(inverse.clone().multiply(o.matrixWorld)); return geometry;
    });
    const combined = mergeGeometries(geometries, false);
    geometries.forEach(g => g.dispose());
    if (!combined) continue;
    const batch = mesh(combined, objects[0].material, null, group);
    batch.name = 'Fixed fittings · shared material'; batch.castShadow = objects[0].castShadow; batch.receiveShadow = objects[0].receiveShadow;
    objects.forEach(o => { o.removeFromParent(); o.geometry.dispose(); });
  }
}

// Cut geometry is real geometry so browser rendering and exported 3D views agree.
// Keeping the cut plane in the mesh avoids renderer-only clipping artifacts.
function halfGeometry(source, side) {
  const geometry = source.index ? source.toNonIndexed() : source.clone();
  const p = geometry.attributes.position, n = geometry.attributes.normal, uv = geometry.attributes.uv;
  const positions = [], normals = [], uvs = [];
  const vertex = i => ({ p: V(p.getX(i), p.getY(i), p.getZ(i)), n: V(n.getX(i), n.getY(i), n.getZ(i)), uv: new THREE.Vector2(uv?.getX(i) || 0, uv?.getY(i) || 0) });
  for (let i = 0; i < p.count; i += 3) {
    const polygon = [vertex(i), vertex(i + 1), vertex(i + 2)], clipped = [];
    for (let j = 0; j < polygon.length; j++) {
      const a = polygon[j], b = polygon[(j + 1) % polygon.length], insideA = a.p.x * side >= -1e-8, insideB = b.p.x * side >= -1e-8;
      if (insideA) clipped.push(a);
      if (insideA !== insideB) { const t = -a.p.x / (b.p.x - a.p.x); clipped.push({ p: a.p.clone().lerp(b.p, t), n: a.n.clone().lerp(b.n, t).normalize(), uv: a.uv.clone().lerp(b.uv, t) }); }
    }
    for (let j = 1; j + 1 < clipped.length; j++) for (const a of [clipped[0], clipped[j], clipped[j + 1]]) { positions.push(...a.p.toArray()); normals.push(...a.n.toArray()); uvs.push(...a.uv.toArray()); }
  }
  geometry.dispose(); if (positions.length === 0) return null; const result = new THREE.BufferGeometry(); result.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); result.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); result.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); result.computeBoundingSphere(); return result;
}


function makePlate() {
  const g = new THREE.Group(); g.name = 'Thrown porcelain plate · 25 cm';
  const ceramic = mat('#e7e0cc', .25, { metalness: .03 });
  g.add(lathe([[0, .004], [.074, .004], [.092, .006], [.116, .014], [.127, .016], [.129, .014], [.125, .010], [.095, 0], [.040, -.002], [.038, 0], [0, .002]], ceramic, 56));
  const line = mesh(new THREE.TorusGeometry(.122, .00085, 5, 56), mat('#6a7958', .36), [0, .0145, 0], g); line.rotation.x = Math.PI / 2;
  return g;
}
function makeBowl(radius = .068, color = '#d8dbc9', prep = false) {
  const g = new THREE.Group(); const ceramic = mat(color, .31);
  // Follow the outside from the underside, around the foot and lip, and down
  // the inside. The old reversed contour culled the inner floor and exposed
  // the tabletop through it as the camera moved. A real foot lifts the body
  // 4 mm while its 4 mm ceramic floor remains a closed, upward-facing surface.
  const profile = prep ? [
    // A broad, shallow well leaves room for fingertips around the egg. Its
    // floor stays at the same supported height as the other ceramic bowls.
    [0, .0035], [radius * .38, .0035], [radius * .39, 0], [radius * .56, 0],
    [radius * .57, .004], [radius * .89, .004], [radius * .94, .008],
    [radius * 1.025, .027], [radius * 1.05, .035], [radius * 1.04, .039],
    [radius * 1.015, .040], [radius * .99, .036], [radius * .94, .020],
    [radius * .905, .010], [radius * .88, .008], [0, .008],
  ] : [
    [0, .0035], [radius * .38, .0035], [radius * .39, 0], [radius * .56, 0],
    [radius * .57, .004], [radius * .83, .021], [radius * 1.05, .053],
    [radius * 1.045, .055], [radius * 1.025, .056], [radius * 1.01, .0555],
    [radius, .054], [radius * .73, .025], [radius * .54, .008], [0, .008],
  ];
  const body = lathe(profile, ceramic, 48);
  body.name = 'Glazed bowl · closed floor, rounded lip and raised foot'; g.add(body);
  return g;
}

function makeEggshell(side, source) {
  const g = new THREE.Group(); g.name = `Cracked eggshell · ${side < 0 ? 'left' : 'right'} half`;
  // Cut the actual intact geometry at X=0. The left hand owns the negative-X
  // half, so its convex exterior remains outside and its concavity faces the
  // other half. Rotating opposite hemispheres had made the opening look )(.
  const ellipsoid = source.clone().scale(1, 1.3, 1), outer = halfGeometry(ellipsoid, side); ellipsoid.dispose();
  mesh(outer, mat('#dac6a6', .78), null, g).name = 'Eggshell exterior';
  const inner = outer.clone().scale(.945, .945, .945), normals = inner.attributes.normal;
  const indices = [];
  for (let i = 0; i < normals.count; i++) normals.setXYZ(i, -normals.getX(i), -normals.getY(i), -normals.getZ(i));
  for (let i = 0; i < normals.count; i += 3) indices.push(i, i + 2, i + 1);
  inner.setIndex(indices);
  mesh(inner, mat('#f1e5d0', .87), null, g).name = 'Eggshell inner membrane';

  // Close the shell's thickness at the fracture. The rim is real geometry with
  // the same inward-facing normal as the opening, rather than a double-sided
  // exterior that also paints the cavity brown in low-angle views.
  const boundary = new Map(), positions = outer.attributes.position;
  for (let i = 0; i < positions.count; i++) if (Math.abs(positions.getX(i)) < 1e-8) {
    const p = V(0, positions.getY(i), positions.getZ(i)); boundary.set(`${Math.round(p.y * 1e9)},${Math.round(p.z * 1e9)}`, p);
  }
  const rim = [...boundary.values()].sort((a, b) => Math.atan2(a.z / .023, a.y / .0299) - Math.atan2(b.z / .023, b.y / .0299));
  const rimPositions = [], rimNormals = [], rimIndices = [], normal = V(-side, 0, 0);
  rim.forEach(p => { rimPositions.push(...p.toArray(), ...p.clone().multiplyScalar(.945).toArray()); rimNormals.push(...normal.toArray(), ...normal.toArray()); });
  for (let i = 0; i < rim.length; i++) {
    const a = i * 2, b = ((i + 1) % rim.length) * 2;
    const face = rim[(i + 1) % rim.length].clone().sub(rim[i]).cross(rim[i].clone().multiplyScalar(-.055));
    if (face.dot(normal) > 0) rimIndices.push(a, b, a + 1, b, b + 1, a + 1);
    else rimIndices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const edge = new THREE.BufferGeometry(); edge.setAttribute('position', new THREE.Float32BufferAttribute(rimPositions, 3)); edge.setAttribute('normal', new THREE.Float32BufferAttribute(rimNormals, 3)); edge.setIndex(rimIndices);
  mesh(edge, mat('#ebdcc1', .86), null, g).name = 'Eggshell fracture edge';
  return g;
}

function shellRestPosition(shell, bowl, side) {
  // Compute support once from the real rendered ceramic and shell vertices.
  // The discarded halves lean against the bowl wall; a fixed center height
  // left them hovering after their hemisphere ownership was corrected.
  const rotation = qEuler(0, 0, side * .60), p = V(), origin = V(), down = V(0, -1, 0), sampled = new Set();
  const ray = new THREE.Raycaster(origin, down), positions = shell.getObjectByName('Eggshell exterior').geometry.attributes.position;
  const x = bowl.position.x + side * .023, z = bowl.position.z;
  bowl.updateWorldMatrix(true, true);
  let height = -Infinity;
  for (let i = 0; i < positions.count; i++) {
    p.fromBufferAttribute(positions, i); const key = `${p.x},${p.y},${p.z}`;
    if (sampled.has(key)) continue; sampled.add(key); p.applyQuaternion(rotation);
    ray.set(origin.set(x + p.x, bowl.position.y + .1, z + p.z), down);
    const contact = ray.intersectObject(bowl, true)[0];
    if (contact) height = Math.max(height, contact.point.y - p.y);
  }
  return V(x, height + .00015, z);
}

function shellReleasePositions(arms, shells, bowl) {
  // Two hands cannot follow both halves down into this small waste bowl.
  // Measure the real posed skin (including the first uncurling frames), then
  // release above its lip with the same safe separation used over the pan.
  const vertex = V(); let lowest = Infinity;
  arms.forEach((arm, i) => {
    const side = i ? 1 : -1, hand = arm.hand, position = hand.position.clone(), quaternion = hand.quaternion.clone();
    const shellQ = qEuler(0, 0, side * .60), q = shellQ.clone().multiply(qEuler(0, Math.PI, side * Math.PI / 2));
    hand.quaternion.copy(q); hand.position.copy(hand.userData.gripAnchors.egg).applyQuaternion(q).negate();
    for (const t of [0, .06, .12, .18, .24, .28]) {
      const curl = 1 - smooth(range(t, 0, .24)), thumb = 1 - smooth(range(t, 0, .72));
      hand.userData.pose('egg', curl, curl, thumb); hand.updateWorldMatrix(true, true);
      hand.traverse(mesh => {
        if (!mesh.isMesh) return;
        for (let j = 0; j < mesh.geometry.attributes.position.count; j++) lowest = Math.min(lowest, mesh.getVertexPosition(j, vertex).applyMatrix4(mesh.matrixWorld).y);
      });
    }
    const positions = shells[i].getObjectByName('Eggshell exterior').geometry.attributes.position;
    for (let j = 0; j < positions.count; j++) lowest = Math.min(lowest, vertex.fromBufferAttribute(positions, j).applyQuaternion(shellQ).y);
    hand.position.copy(position); hand.quaternion.copy(quaternion); hand.userData.pose('rest'); hand.updateWorldMatrix(true, true);
  });
  const height = new THREE.Box3().setFromObject(bowl).max.y + .008 - lowest;
  return [-1, 1].map(side => V(bowl.position.x + side * .046, height, bowl.position.z));
}
function makeBread(seed) {
  const group = new THREE.Group(); group.name = 'Sourdough slice ' + seed;
  const crust = mat('#b47832', .88), crumb = mat('#e5cc92', .93), underside = mat('#dec48a', .95);
  box(.111, .021, .118, crust, .009, [0, .0105, 0], group);
  box(.094, .022, .102, crumb, .008, [0, .011, 0], group);
  const bottom = box(.092, .0006, .10, underside, .0003, [0, -.0002, 0], group); bottom.castShadow = false;
  const random = seeded(seed), poreMaterial = mat('#ac8248', .98);
  const pores = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 7), poreMaterial, 42); pores.castShadow = false; group.add(pores);
  const m = new THREE.Matrix4(), q = qEuler(-Math.PI / 2);
  for (let i = 0; i < 42; i++) { const x = (random() - .5) * .082, z = (random() - .5) * .088, r = .0007 + random() ** 2 * .0024; m.compose(V(x, .0225, z), q, V(r, r * (.5 + random()), r)); pores.setMatrixAt(i, m); }
  const crumbRaw = new THREE.Color('#e5cc92'), crumbToast = new THREE.Color('#a86c2e'), undersideRaw = new THREE.Color('#dec48a'), undersideToast = new THREE.Color('#8b5425'), crustRaw = new THREE.Color('#b47832'), crustToast = new THREE.Color('#67401e');
  let lastFront = NaN, lastBack = NaN;
  group.userData.setDoneness = (front = 0, back = 0) => {
    if (front === lastFront && back === lastBack) return;
    lastFront = front; lastBack = back;
    crumb.color.copy(crumbRaw).lerp(crumbToast, clamp(back / 1.4)); underside.color.copy(undersideRaw).lerp(undersideToast, clamp(front / 1.4)); crust.color.copy(crustRaw).lerp(crustToast, clamp((front + back) / 3));
  };
  return group;
}
function makeEgg() {
  const group = new THREE.Group(); group.name = 'One continuous egg from shell to pan to plate';
  const positions = [], colors = [], indices = [], rings = 8, segments = 64;
  for (let r = 0; r <= rings; r++) for (let i = 0; i <= segments; i++) {
    const a = i / segments * Math.PI * 2, f = r / rings, wobble = 1 + .055 * Math.sin(a * 5) + .035 * Math.cos(a * 9);
    positions.push(Math.cos(a) * .070 * f * wobble, .0015 + .004 * (1 - f) ** .8, Math.sin(a) * .058 * f * wobble);
    colors.push(1, 1, 1);
    if (r < rings && i < segments) { const k = r * (segments + 1) + i; indices.push(k, k + 1, k + segments + 1, k + 1, k + segments + 2, k + segments + 1); }
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3)); geo.setIndex(indices); geo.computeVertexNormals();
  const whiteMat = new THREE.MeshPhysicalMaterial({ color: '#fff6d6', roughness: .45, metalness: 0, vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity: 1, clearcoat: .18 });
  const white = mesh(geo, whiteMat, null, group); white.name = 'Continuous egg white';
  const yolkMat = new THREE.MeshPhysicalMaterial({ color: '#e9a31b', roughness: .24, clearcoat: .38, clearcoatRoughness: .25 });
  ellipsoid(.023, [1, .53, 1.03], yolkMat, [.010, .016, -.004], group, 30);
  const freckle = new THREE.InstancedMesh(new THREE.SphereGeometry(.0012, 6, 4), mat('#c59b4e', .8), 14); group.add(freckle);
  const matrix = new THREE.Matrix4(); for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; matrix.compose(V(Math.cos(a) * .064, .002, Math.sin(a) * .052), IDENTITY, V(1.2, .35, .8)); freckle.setMatrixAt(i, matrix); }
  let lastDoneness = NaN, lastBrowning = NaN;
  group.userData.setDoneness = (n = 0) => {
    if (n === lastDoneness) return;
    lastDoneness = n;
    const done = clamp(n), browning = clamp(n - .35);
    whiteMat.opacity = .42 + done * .58; whiteMat.roughness = .25 + done * .22;
    // Raw albumen does not change its vertex colors. Avoid uploading a 585-
    // vertex color buffer during every pickup frame, idle view, or pause.
    if (browning !== lastBrowning) {
      lastBrowning = browning;
      const c = geo.attributes.color;
      for (let r = 0; r <= rings; r++) {
        const edge = Math.max(0, r / rings - .80) / .2 * browning;
        for (let i = 0; i <= segments; i++) c.setXYZ(r * (segments + 1) + i, 1 - edge * .24, .98 - edge * .42, .83 - edge * .52);
      }
      c.needsUpdate = true;
    }
    freckle.visible = n > .55; yolkMat.color.set(n > 1.15 ? '#d98d18' : '#efab22');
  };
  return group;
}
function makeTomatoSlice(index) {
  const g = new THREE.Group(); g.name = 'Tomato slice ' + (index + 1);
  cylinder(.030, .0305, .007, mat('#b93625', .43), [0, .0035, 0], g, 32);
  cylinder(.0277, .0277, .0074, mat('#e96843', .39), [0, .0038, 0], g, 32);
  for (let j = 0; j < 3; j++) {
    const a = j / 3 * Math.PI * 2;
    const chamber = ellipsoid(.012, [.75, .12, 1.1], mat('#a62e23', .33), [Math.cos(a) * .014, .008, Math.sin(a) * .014], g, 14); chamber.rotation.y = -a;
    for (let k = 0; k < 3; k++) { const angle = a + (k - 1) * .36; const seed = ellipsoid(.0017, [.7, .27, 1.25], mat('#e4bd72', .38), [Math.cos(angle) * .016, .0092, Math.sin(angle) * .016], g, 8); seed.rotation.y = -angle; }
  }
  cylinder(.005, .005, .008, mat('#eea169', .45), [0, .004, 0], g, 12); return g;
}
function makeLeaf(index) {
  const shape = new THREE.Shape(); shape.moveTo(0, -.019); shape.bezierCurveTo(-.016, -.009, -.015, .012, 0, .025); shape.bezierCurveTo(.014, .012, .014, -.009, 0, -.019);
  const geo = new THREE.ShapeGeometry(shape, 8); geo.rotateX(-Math.PI / 2);
  const g = new THREE.Group(); const leaf = mesh(geo, mat(index % 2 ? '#447331' : '#65883e', .58, { side: THREE.DoubleSide }), null, g);
  const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, .002 + Math.abs(p.getX(i)) * .16); p.needsUpdate = true; geo.computeVertexNormals();
  tube([[0, .003, .019], [0, .004, 0], [0, .006, -.025]], .00045, mat('#9ab16a', .7), g);
  leaf.receiveShadow = true; return g;
}

function makePan() {
  const g = new THREE.Group(); g.name = 'Carbon steel pan · 28 cm';
  const iron = mat('#333b37', .40, { metalness: .74 });
  g.add(lathe([[0, -.003], [.092, -.003], [.117, .001], [.133, .025], [.139, .030], [.142, .030], [.141, .023], [.119, -.010], [0, -.012]], iron, 64));
  const lip = mesh(new THREE.TorusGeometry(.1395, .0015, 6, 64), mat('#6b736b', .30, { metalness: .9 }), [0, .028, 0], g); lip.rotation.x = Math.PI / 2;
  const handle = new THREE.Group(); handle.rotation.y = -.80; g.add(handle);
  box(.028, .012, .19, mat('#303b32', .7), .006, [0, .022, .225], handle);
  box(.019, .006, .065, iron, .003, [0, .019, .142], handle);
  for (const z of [.173, .21]) { const rivet = cylinder(.003, .003, .014, mat('#a8a99c', .3, { metalness: .9 }), [0, .022, z], handle, 12); rivet.castShadow = false; }
  const eye = mesh(new THREE.TorusGeometry(.005, .0015, 5, 16), iron, [0, .029, .304], handle); eye.rotation.x = Math.PI / 2;
  g.userData.handleGrip = V(0, .022, .245).applyAxisAngle(Y, -.80); return g;
}
function makeTurner() {
  const g = new THREE.Group(); g.name = 'Slotted steel turner';
  const steel = mat('#b6bdb3', .27, { metalness: .92 });
  const shape = new THREE.Shape(); shape.moveTo(-.046, -.040); shape.lineTo(.046, -.040); shape.lineTo(.040, .040); shape.lineTo(-.040, .040); shape.closePath();
  for (let i = 0; i < 5; i++) { const x = -.029 + i * .0145, hole = new THREE.Path(); hole.moveTo(x - .003, -.027); hole.lineTo(x - .003, .027); hole.lineTo(x + .003, .027); hole.lineTo(x + .003, -.027); hole.closePath(); shape.holes.push(hole); }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: .0018, bevelEnabled: true, bevelSize: .00045, bevelThickness: .0003, bevelSegments: 1, steps: 1 }); geo.rotateX(-Math.PI / 2); mesh(geo, steel, [0, 0, 0], g);
  tube([[0, .006, .035], [0, .028, .085], [0, .070, .135]], .003, steel, g);
  box(.022, .015, .105, mat('#775237', .67), .006, [0, .070, .17], g);
  for (const z of [.14, .20]) cylinder(.0028, .0028, .016, steel, [0, .070, z], g, 10);
  g.userData.grip = V(0, .070, .169); g.userData.handQuaternion = TOOL_GRIP_Q.clone(); g.userData.handAnchor = V(...GRIP_FITS.turner.anchor); g.userData.handPose = 'turner'; return g;
}
function makeKnife() {
  const g = new THREE.Group(); g.name = 'Chef knife · honed steel';
  const steel = mat('#c4ccc6', .23, { metalness: .93 });
  const shape = new THREE.Shape(); shape.moveTo(-.078, .001); shape.quadraticCurveTo(-.066, .031, -.052, .040); shape.lineTo(.027, .040); shape.lineTo(.036, .005); shape.lineTo(-.078, .001);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: .0017, bevelEnabled: true, bevelSegments: 1, bevelSize: .0004, bevelThickness: .0003 }); geo.rotateY(Math.PI / 2);
  mesh(geo, steel, [0, 0, 0], g);
  // An offset bolster keeps the knuckles above the board during a full cut.
  box(.018, .032, .026, steel, .003, [0, .043, .042], g);
  box(.018, .022, .091, mat('#493a2e', .59), .005, [0, .061, .083], g);
  for (const z of [.055, .090, .117]) { const rivet = cylinder(.0026, .0026, .019, steel, [0, .061, z], g, 10); rivet.rotation.z = Math.PI / 2; }
  g.userData.grip = V(0, .061, .084); g.userData.handQuaternion = TOOL_GRIP_Q.clone(); g.userData.handAnchor = V(...GRIP_FITS.knife.anchor); g.userData.handPose = 'knife'; return g;
}
function makeTongs() {
  const g = new THREE.Group(); g.name = 'Spring tongs · silicone tips';
  const steel = mat('#aeb8af', .30, { metalness: .87 }), silicone = mat('#334c41', .9);
  const arms = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(0, .065, .195); g.add(pivot);
    tube([[side * .008, 0, 0], [side * .010, -.006, -.065], [side * .014, -.035, -.135], [side * .018, -.065, -.195]], .004, steel, pivot);
    const jaw = box(.021, .014, .050, silicone, .006, [side * .018, -.065, -.195], pivot); jaw.rotation.y = side * .05; arms.push(pivot);
  }
  const spring = mesh(new THREE.TorusGeometry(.010, .0025, 5, 18, Math.PI), steel, [0, .065, .196], g); spring.rotation.x = Math.PI / 2;
  g.userData.setOpen = amount => { g.userData.openAmount = amount; arms.forEach((a, i) => a.rotation.y = (i ? -1 : 1) * (.16 + amount * .22)); };
  g.userData.setOpen(.75); g.userData.grip = V(0, .063, .165); g.userData.handQuaternion = TOOL_GRIP_Q.clone(); g.userData.handAnchor = V(...GRIP_FITS.tongs.anchor); g.userData.handPose = 'tongs'; return g;
}
function makeOil() {
  const g = new THREE.Group(); g.name = 'Olive oil bottle · reusable';
  const glass = new THREE.MeshPhysicalMaterial({ color: '#68824b', roughness: .18, metalness: .03, transparent: true, opacity: .62, transmission: .12, thickness: .005 });
  g.add(lathe([[0, .003], [.035, .003], [.038, .010], [.038, .132], [.025, .164], [.012, .174], [.012, .212], [.010, .214], [.008, .207], [.008, .171], [.031, .132], [.031, .011], [0, .011]], glass, 36));
  const liquid = cylinder(.031, .031, .109, mat('#9c9d28', .24, { transparent: true, opacity: .86 }), [0, .0645, 0], g, 32);
  cylinder(.014, .014, .018, mat('#555c44', .42), [0, .202, 0], g, 24);
  const spout = cylinder(.004, .005, .036, mat('#aaa795', .25, { metalness: .91 }), [0, .226, 0], g, 14); spout.rotation.z = .22;
  tag(g, 'OLIVE', 'EXTRA VIRGIN', [0, .090, .0385], [.061, .068], '#e9dfb9', '#46573a');
  g.userData.grip = V(0, .085, 0); g.userData.spout = V(-.004, .244, 0); g.userData.liquid = liquid;
  g.userData.handQuaternion = UPRIGHT_GRIP_Q.clone(); g.userData.handAnchor = V(...GRIP_FITS.oil.anchor); g.userData.handPose = 'oil'; return g;
}
function makeSeasoner(pepper = false) {
  const g = new THREE.Group(); g.name = pepper ? 'Pepper mill' : 'Sea salt shaker';
  const material = mat(pepper ? '#815838' : '#d7d5c1', pepper ? .58 : .34);
  const profile = pepper ? [[0, 0], [.025, 0], [.029, .007], [.026, .032], [.017, .061], [.020, .094], [.029, .115], [.025, .123], [0, .123]] : [[0, .001], [.025, .001], [.029, .014], [.029, .077], [.023, .102], [0, .103]];
  g.add(lathe(profile, material, 32));
  const cap = new THREE.Group(); cap.position.y = pepper ? .121 : .102; g.add(cap);
  cylinder(pepper ? .027 : .024, pepper ? .029 : .024, pepper ? .020 : .010, mat(pepper ? '#6b482f' : '#989f8f', .37, { metalness: pepper ? .15 : .8 }), [0, .005, 0], cap, 28);
  if (pepper) ellipsoid(.005, [1, .7, 1], mat('#afad97', .29, { metalness: .8 }), [0, .019, 0], cap, 12);
  else for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; cylinder(.001, .001, .001, mat('#333a31', .9), [Math.cos(a) * .010, .0105, Math.sin(a) * .010], cap, 7); }
  tag(g, pepper ? 'PEPPER' : 'SEA SALT', pepper ? 'FRESHLY GROUND' : 'FLAKES', [0, .056, .027], [.044, .035], '#e9e4cf', '#4a563d');
  g.userData.grip = V(0, pepper ? .060 : .053, 0); g.userData.cap = cap;
  g.userData.handQuaternion = UPRIGHT_GRIP_Q.clone(); g.userData.handAnchor = V(...GRIP_FITS[pepper ? 'pepper' : 'salt'].anchor); g.userData.handPose = pepper ? 'pepper' : 'salt'; return g;
}

export function createChefKitchen() {
  const group = new THREE.Group(); group.name = 'Chef kitchen · working pantry and articulated hands';
  const staticGroup = new THREE.Group(); staticGroup.name = 'Fixed cooking appliances and containers';
  const movableGroup = new THREE.Group(); movableGroup.name = 'Movable pantry, tools, hands and food'; movableGroup.userData.movable = true;
  group.add(staticGroup, movableGroup);
  const anchors = Object.fromEntries(Object.entries(KITCHEN_ANCHORS).map(([key, value]) => [key, point(value)]));
  const wood = mat('#c99f69', .78), steel = mat('#83968c', .37, { metalness: .78 }), stone = mat('#c5c4ac', .88);
  const plateBase = anchors.plate.clone();
  const panHousing = box(.38, .043, .34, mat('#3d5147', .5, { metalness: .48 }), .012, anchors.pan.clone().add(V(0, -.0335, 0)), staticGroup); panHousing.name = 'Pan hob housing';
  const hobRing = mesh(new THREE.TorusGeometry(.104, .0015, 5, 52), mat('#878c74', .45), anchors.pan.clone().add(V(0, -.0135, 0)), staticGroup); hobRing.rotation.x = Math.PI / 2;
  const grillHousing = box(.38, .046, .31, mat('#444b3c', .47, { metalness: .55 }), .012, anchors.grill.clone().add(V(0, -.032, 0)), staticGroup); grillHousing.name = 'Grill housing';
  box(.30, .008, .25, mat('#2c332d', .75, { metalness: .45 }), .005, anchors.grill.clone().add(V(0, -.005, 0)), staticGroup);
  for (let i = 0; i < 15; i++) box(.004, .0025, .232, mat('#596254', .5, { metalness: .65 }), .001, anchors.grill.clone().add(V((i - 7) * .018, -.00125, 0)), staticGroup);
  const knobs = [anchors.pan, anchors.grill].map((a, i) => {
    const knob = new THREE.Group(); knob.name = (i ? 'Grill' : 'Pan') + ' heat knob · physical turn';
    // The dial needs a real spindle beyond its appliance's front face. A
    // shared old Z offset partly buried the pan control and trapped the
    // thumb behind the grill dial, despite an exact pad-to-knob contact.
    const front = a.z + (i ? .155 : .170);
    knob.position.set(a.x + .12, a.y - .026, front + .028);
    const bezel = cylinder(.010, .010, .004, steel, [knob.position.x, knob.position.y, front + .002], staticGroup, 24); bezel.rotation.x = Math.PI / 2; bezel.name = (i ? 'Grill' : 'Pan') + ' control mounting bezel';
    const spindle = cylinder(.0055, .0055, .018, steel, [knob.position.x, knob.position.y, front + .011], staticGroup, 20); spindle.rotation.x = Math.PI / 2; spindle.name = (i ? 'Grill' : 'Pan') + ' control spindle';
    const body = cylinder(.014, .014, .020, steel, [0, 0, 0], knob, 24); body.rotation.x = Math.PI / 2;
    box(.002, .009, .002, mat('#e3ddc5'), .0004, [0, .004, .011], knob);
    knob.userData.axis = V(0, 0, 1); movableGroup.add(knob); return knob;
  });
  box(.57, .025, .38, wood, .015, anchors.board.clone().add(V(.04, -.0125, .01)), staticGroup);
  for (let i = 0; i < 11; i++) { const groove = box(.0010, .00015, .338, mat('#a98150', .82), .00005, anchors.board.clone().add(V((i - 5) * .046 + .04, .00015, .01)), staticGroup); groove.castShadow = false; }
  // The pantry containers remain in place when their contents leave.
  const basket = new THREE.Group(); basket.position.set(anchors.bread.x, .950, anchors.bread.z); staticGroup.add(basket);
  box(.225, .018, .16, mat('#9c7849', .92), .016, [0, .009, 0], basket);
  for (const z of [-.077, .077]) {
    // A low chef-facing lip exposes even the final slice's grasping edge.
    // The rear woven wall retains the stock; fingers no longer cross a tall
    // front rail to reach the bottom slice.
    const front = z > 0, height = front ? .024 : .048, center = .005 + height / 2;
    box(.225, height, .009, mat('#b3905b', .9), .004, [0, center, z], basket);
    for (let i = 0; i < 12; i++) box(.005, height - .001, .011, mat('#d0ac73', .93), .002, [(i - 5.5) * .018, center, z], basket);
  }
  box(.208, .004, .145, mat('#e7dec6', .98), .002, [0, .025, 0], basket);
  const eggBowl = makeBowl(.085, '#d0d8c4', true); eggBowl.name = 'Egg stock bowl · broad shallow prep well'; eggBowl.position.set(anchors.egg.x, BOWL_BASE_Y, anchors.egg.z); eggBowl.scale.y = .65; staticGroup.add(eggBowl);
  const shellBowl = makeBowl(.071, '#9aa899'); shellBowl.name = 'Discarded eggshell bowl'; shellBowl.position.set(anchors.shells.x, BOWL_BASE_Y, anchors.shells.z); staticGroup.add(shellBowl);
  const butterDish = new THREE.Group(); butterDish.position.set(anchors.butter.x, .95, anchors.butter.z); staticGroup.add(butterDish);
  box(.15, .014, .10, mat('#e3dfca', .3), .011, [0, .007, 0], butterDish); box(.137, .006, .088, mat('#c9cdb8', .5), .004, [0, .015, 0], butterDish);
  const cheeseDish = box(.13, .012, .13, mat('#e3dfca', .3), .006, [anchors.cheese.x, .956, anchors.cheese.z], staticGroup);
  const tomatoBowl = makeBowl(.074, '#c6aa82'); tomatoBowl.name = 'Tomato stock bowl'; tomatoBowl.position.set(anchors.tomato.x, BOWL_BASE_Y, anchors.tomato.z); tomatoBowl.scale.y = .65; staticGroup.add(tomatoBowl);
  const basilPot = new THREE.Group(); basilPot.position.set(anchors.basil.x, .95, anchors.basil.z); staticGroup.add(basilPot);
  basilPot.add(lathe([[.029, 0], [.040, .077], [.044, .079], [.044, .068], [.035, .064], [.026, .004]], mat('#9c6344', .91), 28)); cylinder(.036, .036, .003, mat('#3c3a28', .98), [0, .069, 0], basilPot);
  const green = mat('#536d39', .83); for (let i = 0; i < 7; i++) { const a = i * 2.4, stemTop = V(Math.sin(a) * .028, .105 + (i % 3) * .015, Math.cos(a) * .028); tube([[0, .070, 0], [Math.sin(a) * .013, .090, Math.cos(a) * .013], stemTop], .0011, green, basilPot); const leaf = makeLeaf(i); leaf.position.copy(stemTop); leaf.rotation.set(.2, a, .15); basilPot.add(leaf); }
  // Working ends face the counter and handles face the chef. A sideways
  // resting handle required a reversed wrist before it could even be lifted.
  const utensilRest = box(.06, .012, .12, stone, .008, [anchors.turner.x, .956, anchors.turner.z + .025], staticGroup);
  const knifeRest = box(.06, .009, .15, stone, .006, [anchors.knife.x, .955, anchors.knife.z + .015], staticGroup);
  for (const x of [anchors.knife.x - .007, anchors.knife.x + .007]) box(.008, .013, .10, mat('#7e6c51', .85), .003, [x, .966, anchors.knife.z + .01], staticGroup);
  const tongsRest = box(.08, .01, .09, stone, .006, [anchors.tongs.x, .955, anchors.tongs.z + .03], staticGroup);
  const pan = makePan(); pan.position.copy(anchors.pan); staticGroup.add(pan);
  const oil = makeOil(), salt = makeSeasoner(), pepper = makeSeasoner(true), turner = makeTurner(), knife = makeKnife(), tongs = makeTongs();
  const tools = { oil, salt, pepper, turner, knife, tongs };
  const homes = { oil: { p: anchors.oil, q: qEuler() }, salt: { p: anchors.salt, q: qEuler() }, pepper: { p: anchors.pepper, q: qEuler() }, turner: { p: anchors.turner, q: qEuler() }, knife: { p: anchors.knife, q: qEuler() }, tongs: { p: anchors.tongs, q: qEuler() } };
  Object.entries(tools).forEach(([key, o]) => { movableGroup.add(o); setTransform(o, homes[key].p, homes[key].q); o.userData.owner = 'counter'; });
  const breads = [31, 45, 61, 83].map(makeBread); breads.forEach(o => movableGroup.add(o));
  const breadHomes = breads.map((_, i) => anchors.bread.clone().add(V((i % 2 ? 1 : -1) * .018, (3 - i) * .023, 0)));
  const plates = Array.from({ length: 3 }, makePlate); plates.forEach(o => movableGroup.add(o));
  const egg = makeEgg(); movableGroup.add(egg); egg.visible = false;
  const wholeEgg = ellipsoid(.023, [1, 1.30, 1], mat('#dac6a6', .78), anchors.egg, movableGroup, 26); wholeEgg.name = 'Whole egg from pantry';
  const shells = [-1, 1].map(side => { const shell = makeEggshell(side, wholeEgg.geometry); movableGroup.add(shell); return shell; });
  const shellRestPositions = shells.map((shell, i) => shellRestPosition(shell, shellBowl, i ? 1 : -1));
  const restShells = () => shells.forEach((shell, i) => { shell.visible = true; shell.position.copy(shellRestPositions[i]); shell.quaternion.copy(qEuler(0, 0, (i ? 1 : -1) * .6)); shell.userData.owner = 'shell-bowl'; });
  const butter = [0, 1, 2].map(i => { const o = box(.026, .018, .025, new THREE.MeshPhysicalMaterial({ color: '#e9cb6e', roughness: .43, clearcoat: .08 }), .004, null, movableGroup); o.name = 'Butter portion ' + (i + 1); return o; });
  const butterHomes = butter.map((_, i) => anchors.butter.clone().add(V((i - 1) * .037, 0, 0)));
  const cheese = box(.097, .0055, .105, mat('#e9b239', .48), .003, anchors.cheese, movableGroup); cheese.name = 'Cheddar from pantry';
  const tomato = ellipsoid(.035, [1.08, .91, 1.0], mat('#c94d32', .36), anchors.tomato, movableGroup, 30); tomato.name = 'Whole ripe tomato';
  const tomatoCrown = new THREE.Group(); for (let i = 0; i < 5; i++) { const leaf = makeLeaf(i); leaf.scale.set(.50, .5, .50); leaf.rotation.y = i * Math.PI * 2 / 5; tomatoCrown.add(leaf); } tomatoCrown.position.y = .032; tomato.add(tomatoCrown);
  const slices = Array.from({ length: 6 }, (_, i) => { const o = makeTomatoSlice(i); movableGroup.add(o); return o; });
  const basil = Array.from({ length: 3 }, (_, i) => { const o = makeLeaf(i); o.name = 'Picked basil leaf ' + (i + 1); movableGroup.add(o); return o; });
  const basilHomes = basil.map((_, i) => anchors.basil.clone().add(V((i - 1) * .024, .015 + i * .012, (i % 2) * .02)));
  basilHomes.forEach((home, i) => { const petiole = V(0, .003, .019).applyQuaternion(qEuler(.1, i * 1.7, .12)).add(home); tube([anchors.basil.clone().setY(1.019), home.clone().lerp(anchors.basil.clone().setY(1.019), .45), petiole], .0011, green, staticGroup); });
  const left = createChefArm(-1), right = createChefArm(1); movableGroup.add(left.group, right.group);
  const shellRelease = shellReleasePositions([left, right], shells, shellBowl);
  const shellDropSeconds = shellRelease.map((release, i) => Math.sqrt(2 * (release.y - shellRestPositions[i].y) / 9.81));
  const oilFilm = mesh(new THREE.CircleGeometry(.113, 48), mat('#c7aa45', .18, { transparent: true, opacity: .17, metalness: .12, depthWrite: false }), anchors.pan.clone().add(V(0, -.0029, 0)), movableGroup); oilFilm.name = 'Oil film · whole pan floor'; oilFilm.rotation.x = -Math.PI / 2;
  const grillOilFilm = mesh(new THREE.PlaneGeometry(.278, .222), mat('#c7aa45', .22, { transparent: true, opacity: .13, metalness: .15, depthWrite: false }), anchors.grill.clone().add(V(0, .0003, 0)), movableGroup); grillOilFilm.name = 'Oil film · both grill slots'; grillOilFilm.rotation.x = -Math.PI / 2;
  const oilStream = cylinder(.0015, .0021, 1, mat('#d7c44b', .18, { transparent: true, opacity: .78 }), null, movableGroup, 10);
  const grains = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.0011, 0), mat('#e9ddc3', .76, { vertexColors: true }), 28); grains.name = 'Falling salt and pepper'; movableGroup.add(grains); grains.castShadow = false;
  const grainColors = { salt: new THREE.Color('#ece4cb'), pepper: new THREE.Color('#4a3825') };
  let grainColorMode = 'salt';
  // Allocate instance colors before startup shader warmup; the first pinch of
  // salt must not introduce a new instancing shader variant during play.
  for (let i = 0; i < grains.count; i++) grains.setColorAt(i, grainColors.salt);
  grains.instanceColor.needsUpdate = true;
  const cheeseStrings = Array.from({ length: 3 }, () => cylinder(.0013, .0016, 1, mat('#edbf4b', .37), null, movableGroup, 7));
  const cutHalves = [], cutMaterialLinks = []; // A single cut divides the existing sandwich into supported halves.
  for (const side of [-1, 1]) {
    const half = new THREE.Group(); half.name = 'Cut grilled-cheese half';
    for (const [src, y] of [[breads[1], 0], [cheese, .02525], [breads[2], .0285]]) {
      const copy = src.clone(true); copy.position.set(0, y, 0); const empty = [];
      copy.traverse(o => {
        if (!o.isMesh) return;
        const cloneMaterial = original => { const copyMaterial = original.clone(); cutMaterialLinks.push([original, copyMaterial]); return copyMaterial; }; o.material = Array.isArray(o.material) ? o.material.map(cloneMaterial) : cloneMaterial(o.material);
        if (o.isInstancedMesh) { const matrix = new THREE.Matrix4(), kept = []; for (let k = 0; k < o.count; k++) { o.getMatrixAt(k, matrix); if (matrix.elements[12] * side >= 0) kept.push(matrix.clone()); } kept.forEach((m, k) => o.setMatrixAt(k, m)); o.count = kept.length; o.instanceMatrix.needsUpdate = true; if (!o.count) empty.push(o); }
        else { const clipped = halfGeometry(o.geometry, side); if (clipped) o.geometry = clipped; else empty.push(o); }
      }); empty.forEach(o => o.removeFromParent()); if (!empty.includes(copy)) half.add(copy);
    }
    box(.001, .048, .108, mat('#dfca91', .9), .0003, [0, .0255, 0], half); box(.0017, .005, .104, mat('#ecc050', .4), .0005, [0, .02525, 0], half);
    movableGroup.add(half); cutHalves.push(half);
  }
  batchFixedMeshes(staticGroup, pan);
  const frameOwner = { index: 0, breadIndex: 0, id: 'arrival', p: 0, f: {}, orders: [] };
  const restTargets = (options = {}) => {
    const camera = options.cameraPosition ? point(options.cameraPosition) : V(0, 1.55, .68);
    const lean = smooth(range(.55 - camera.z, 0, .15)), y = THREE.MathUtils.lerp(.89, camera.y - .32, lean), z = THREE.MathUtils.lerp(Math.max(.54, camera.z - .10), camera.z - .16, lean);
    return { left: { p: V(camera.x - .18, y, z), q: qEuler(0, Math.PI - .22), pose: 'rest', curl: .5, active: false }, right: { p: V(camera.x + .18, y, z), q: qEuler(0, Math.PI + .22), pose: 'rest', curl: .5, active: false } };
  };
  const stateInfo = { activeTool: null, eggOwner: 'shell', plateOwner: 'counter', stock: {}, held: [], items: [] };
  const motionFrame = { activeGrips: Object.fromEntries(['left', 'right'].map(name => [name, { active: false, wrist: V(), reachAnchor: V(), lookAt: V(), bodyShoulder: V(), releasing: false, curl: 0, pose: 'rest', reachDeficit: 0 }])) };
  let lastTargets = restTargets(), phaseRest = restTargets(), motionKey = '', motionProgress = -1, lastRun = null;
  let armFrame = 0, armDelta = 1 / 60, armSnap = true, reachStarted = { left: false, right: false }, releaseRest = {};
  function refreshMotionFrame() {
    for (const [name, arm] of [['left', left], ['right', right]]) {
      const frame = motionFrame.activeGrips[name], target = lastTargets[name]; frame.active = arm.group.visible; frame.wrist.copy(target.p); frame.reachAnchor.copy(target.reachAnchor || target.p); frame.lookAt.copy(target.lookAt || target.p); frame.bodyShoulder.fromArray(arm.group.userData.joints.bodyShoulder); frame.releasing = !!target.releasing; frame.curl = target.curl; frame.pose = target.pose; frame.wristFreedom = target.wristFreedom || 0; frame.reachDeficit = arm.group.userData.joints.reachDeficit;
    }
    return motionFrame;
  }
  function reframeArms(options = {}) {
    const armOptions = { ...options, frame: armFrame, deltaSeconds: armDelta, snap: options.snap || armSnap };
    for (const [name, arm] of [['left', left], ['right', right]]) { const target = lastTargets[name]; arm.place(target.p, target.q, target.pose, target.curl, { ...armOptions, wristFreedom: target.wristFreedom || 0 }, target.freeCurl ?? target.curl, target.thumbCurl ?? target.curl); arm.group.updateMatrixWorld(true); }
    return refreshMotionFrame();
  }

  function update(s, dt = 1 / 60, options = {}) {
    const id = s.phase.id, p = s.phase.progress, f = s.food, index = s.index, order = s.currentOrder, ready = s.status === 'ready';
    const active = !ready, menu = order.menu, expired = order.outcome === 'expired';
    const key = `${s.run}:${index}:${id}`, runChanged = lastRun !== s.run, seeking = key === motionKey && p < motionProgress - 1e-6;
    // The camera may lean while a hand reaches. Capture the relaxed endpoints
    // once per action so a moving camera cannot drag a Bezier control point.
    if (key !== motionKey || runChanged || seeking || options.snap) { phaseRest = restTargets(options); reachStarted = { left: false, right: false }; releaseRest = {}; }
    motionKey = key; motionProgress = p; lastRun = s.run;
    armFrame++; armDelta = s.status === 'paused' ? 0 : Math.max(0, Math.min(dt, .10)); armSnap = !!options.snap || runChanged || seeking || ready;
    const armOptions = { ...options, frame: armFrame, deltaSeconds: armDelta, snap: armSnap };
    const targets = { left: { ...phaseRest.left }, right: { ...phaseRest.right } };
    const reachRest = (which, progress) => { if (!reachStarted[which]) { phaseRest[which] = restTargets(options)[which]; if (progress > 0) reachStarted[which] = true; } return phaseRest[which]; };
    const withdrawRest = which => {
      const live = restTargets(options)[which], saved = releaseRest[which] ||= { ...live, frame: armFrame };
      if (saved.frame !== armFrame) {
        // A released hand returns to the moving body, with a bounded endpoint
        // speed. It is no longer an object contact that pins the camera down.
        const delta = live.p.clone().sub(saved.p), distance = delta.length();
        if (distance > 0) saved.p.addScaledVector(delta, Math.min(1, 1.5 * armDelta / distance));
        saved.q.rotateTowards(live.q, 3 * armDelta); saved.frame = armFrame;
      }
      return saved;
    };
    const setHand = (which, position, pose = 'grip', quaternion = qEuler(0, Math.PI), strength = 1) => { targets[which] = { p: position.clone(), q: quaternion.clone(), pose, curl: strength, active: true, reachAnchor: position.clone(), lookAt: position.clone().add(handAnchor(which, pose).applyQuaternion(quaternion)) }; };
    const handAnchor = (which, pose = 'grip') => {
      const calibrated = (which === 'left' ? left.hand : right.hand).userData.gripAnchors?.[pose];
      if (calibrated) return calibrated.clone();
      if (pose === 'egg') return V(which === 'left' ? .015 : -.015, -.034, .076);
      return ['pinch', 'paper', 'knob'].includes(pose) ? V(which === 'left' ? -.0273 : .0273, -.0488, .0707) : V(0, -.036, .078);
    };
    const toolHandQ = object => object.quaternion.clone().multiply(object.userData.handQuaternion || qEuler(0, Math.PI));
    const toolGripStrength = object => object === tongs ? 1 - .13 * range(object.userData.openAmount, .40, .82) : 1;
    const toolWrist = (object, q = toolHandQ(object)) => object.userData.grip.clone().applyQuaternion(object.quaternion).add(object.position).sub((object.userData.handAnchor || handAnchor('right')).clone().applyQuaternion(q));
    const gripHand = (which, object, pose = object.userData.handPose || 'grip', q = null, weight = 1) => {
      q ||= toolHandQ(object);
      const localGrip = object.userData.grip || V(); const grip = localGrip.clone().applyQuaternion(object.quaternion).add(object.position);
      const wrist = grip.clone().sub((object.userData.handAnchor || handAnchor(which, pose)).clone().applyQuaternion(q)); setHand(which, wrist, pose, q, weight * toolGripStrength(object)); targets[which].lookAt.copy(grip); return wrist;
    };
    const reach = (which, grip, t, pose = 'grip', q = qEuler(0, Math.PI)) => {
      const rest = reachRest(which, t), target = grip.clone().sub(handAnchor(which, pose).applyQuaternion(q));
      const approach = pose === 'plate' ? plateApproach(which, rest.p, target, t) : benchReach(rest.p, target, t);
      setHand(which, approach, pose, rest.q.clone().slerp(q, orientReach(t)), pose === 'plate' ? smooth(range(t, .30, .78)) : closeGrip(t));
      if (pose === 'butter') targets[which].thumbCurl = orientReach(t);
      // Dials and bread corners are approached from above. Keep the empty
      // wrist relaxed until orientation settles, then establish the exact
      // contact frame before the loaded pinch closes.
      targets[which].wristFreedom = ['knob', 'bread'].includes(pose) ? 1 - smooth(range(t, .55, .88)) : 1 - smooth(range(t, .25, .65));
      targets[which].reachAnchor.copy(target); targets[which].lookAt.copy(grip);
    };
    const withdraw = (which, start, t, pose = 'rest', q = qEuler(0, Math.PI), startCurl = 1) => {
      const rest = withdrawRest(which);
      // A rim pinch first slips outward from beneath the supported plate,
      // then the index unfolds. Unfurling it in place drove its middle joint
      // down through the board even though the held contact was correct.
      if (pose === 'plate') {
        const outward = start.clone().add(V(which === 'left' ? -.024 : .024, 0, 0)), lifted = outward.clone().add(V(0, .035, 0));
        const wrist = t < .16 ? lerp(start, outward, t / .16) : t < .36 ? lerp(outward, lifted, range(t, .16, .36)) : benchWithdraw(lifted, rest.p, range(t, .36, 1));
        setHand(which, wrist, pose, q.clone().slerp(rest.q, smooth(range(t, .45, 1))), startCurl * (1 - smooth(range(t, .20, .52))));
      } else if (['oil', 'salt', 'pepper'].includes(pose)) {
        // Uncurl in place, then leave by the same clear outside route used
        // for pickup. Rolling or backing away before opening dragged the
        // little finger through the returned bottle.
        const outside = start.clone().add(V(.085, .025, .125).applyQuaternion(homes[pose].q));
        const wrist = t < .20 ? start : t < .50 ? lerp(start, outside, range(t, .20, .50)) : benchWithdraw(outside, rest.p, range(t, .50, 1));
        setHand(which, wrist, pose, q.clone().slerp(rest.q, smooth(range(t, .52, 1))), startCurl * (1 - smooth(range(t, 0, .20))));
      } else if (pose === 'tongs') {
        // Reverse the measured pre-grasp before returning to rest. The wide
        // spring arms must leave the finger gap before the hand unfurls/rolls.
        const outside = start.clone().add(V(.040, .025, .030).applyQuaternion(homes.tongs.q));
        // The final gesture lasts only a fraction of a second: release to a
        // nearby clear position instead of racing all the way to the torso.
        const wrist = lerp(start, outside, range(t, .18, .78));
        const curl = t < .18 ? THREE.MathUtils.lerp(startCurl, .62, smooth(range(t, 0, .18))) : .62 * (1 - smooth(range(t, .82, 1)));
        setHand(which, wrist, pose, q, curl);
      } else if (pose === 'bread') {
        // Slip off the supported corner before lifting and opening. Relaxing
        // the loaded pinch in place made the thumb pad dip into the grille.
        const outward = start.clone().add(V(.018, 0, .018));
        const clear = outward.clone().add(V(0, .040, 0));
        const wrist = t < .16 ? lerp(start, outward, range(t, 0, .16)) : t < .36 ? lerp(outward, clear, range(t, .16, .36)) : benchWithdraw(clear, rest.p, range(t, .36, 1));
        setHand(which, wrist, pose, q.clone().slerp(rest.q, smooth(range(t, .45, 1))), startCurl * (1 - smooth(range(t, .28, .52))));
      } else if (['slice', 'basil', 'butter', 'cheese'].includes(pose)) {
        const clear = start.clone().add(V(0, .045, 0)), wrist = t < .22 ? lerp(start, clear, t / .22) : benchWithdraw(clear, rest.p, range(t, .22, 1));
        setHand(which, wrist, pose, q.clone().slerp(rest.q, smooth(range(t, .36, 1))), startCurl * (1 - smooth(range(t, 0, .32))));
      } else {
        const wrist = benchWithdraw(start, rest.p, range(t, .12, 1));
        if (pose === 'egg') {
          // After the shells are released above the bowl, separate the hands toward their
          // own sides before rolling/unfurling. A fixed-X return made both
          // palms converge over the bowl even though each shell was released.
          const side = which === 'left' ? -1 : 1;
          const separation = clamp((rest.p.x - start.x) * side, .10, .18);
          wrist.x = start.x + side * separation * smooth(range(t, .18, .80));
        }
        setHand(which, wrist, pose, q.clone().slerp(rest.q, smooth(range(t, .28, 1))), startCurl * (1 - smooth(range(t, 0, .24))));
      }
      if (['plate', 'paper', 'butter', 'bread', 'cheese', 'slice', 'basil', 'pinch', 'pepper_cap'].includes(pose)) targets[which].freeCurl = startCurl * (1 - smooth(range(t, .38, .72)));
      if (pose === 'pepper_cap') targets[which].thumbCurl = 1 - smooth(range(t, .12, .90));
      else if (['oil', 'salt', 'pepper'].includes(pose)) targets[which].thumbCurl = 1 - smooth(range(t, .24, .50));
      else if (['butter', 'egg'].includes(pose)) targets[which].thumbCurl = 1 - smooth(range(t, 0, .72));
      targets[which].wristFreedom = smooth(range(t, pose === 'pepper_cap' ? .90 : pose === 'tongs' ? .85 : pose === 'bread' ? .52 : .72, 1));
      targets[which].active = t < .998;
      targets[which].reachAnchor.copy(start); targets[which].lookAt.copy(start).add(handAnchor(which, pose).applyQuaternion(q)); targets[which].releasing = true;
    };
    const reachTool = (which, object, t) => {
      const rest = reachRest(which, t), q = toolHandQ(object), target = toolWrist(object, q), pose = object.userData.handPose || 'grip';
      const spring = object === tongs;
      const outside = target.clone().add((spring ? V(.040, .025, .030) : V(.085, .025, .125)).applyQuaternion(object.quaternion));
      // Open or pre-shape away from the prop, come in along its clear side,
      // then close in place. Neither finger tips nor thumb sweep its body.
      const wrist = t < .58 ? benchReach(rest.p, outside, range(t, 0, .58)) : lerp(outside, target, range(t, .58, .82));
      const strength = spring ? t < .84 ? .62 * smooth(range(t, .20, .52)) : THREE.MathUtils.lerp(.62, toolGripStrength(object), smooth(range(t, .84, 1))) : smooth(range(t, .84, 1)) * toolGripStrength(object);
      setHand(which, wrist, pose, rest.q.clone().slerp(q, orientReach(t)), strength);
      if (!spring) targets[which].thumbCurl = orientReach(t) * toolGripStrength(object);
      targets[which].wristFreedom = 1 - smooth(range(t, .25, .55));
      targets[which].reachAnchor.copy(target); targets[which].lookAt.copy(object.userData.grip).applyQuaternion(object.quaternion).add(object.position);
    };
    const pinchWrist = (which, contact, q = qEuler(0, Math.PI), pose = 'pinch') => contact.clone().sub(handAnchor(which, pose).applyQuaternion(q));
    const pinchAt = (which, contact, q = qEuler(0, Math.PI), pose = 'pinch') => setHand(which, pinchWrist(which, contact, q, pose), pose, q);
    const toolPose = (key, gripPosition, rotation, t) => {
      const object = tools[key], home = homes[key], q = home.q.clone().slerp(rotation, smooth(range(t, .22, .78)));
      const homeGrip = object.userData.grip.clone().applyQuaternion(home.q).add(home.p);
      const desiredGrip = carryPath(homeGrip, gripPosition, t, ['turner', 'knife'].includes(key) ? .045 : .09);
      object.quaternion.copy(q); object.position.copy(desiredGrip).sub(object.userData.grip.clone().applyQuaternion(q)); object.userData.owner = t > 0 ? 'chef' : 'counter';
      return object;
    };
    const offerTool = (key, gripPosition, rotation, a, b, c, d, e, which = 'right') => {
      const object = tools[key], home = homes[key]; const homeGrip = object.userData.grip.clone().applyQuaternion(home.q).add(home.p), handQ = home.q.clone().multiply(object.userData.handQuaternion || qEuler(0, Math.PI));
      if (p < a) { reachTool(which, object, p / a); return false; }
      const travel = p < b ? range(p, a, b) : p < c ? 1 : p < d ? 1 - range(p, c, d) : 0;
      toolPose(key, gripPosition, rotation, travel);
      if (p < d) { gripHand(which, object); stateInfo.activeTool = key; }
      else { const q = handQ, handHome = homeGrip.clone().sub((object.userData.handAnchor || handAnchor(which)).clone().applyQuaternion(q)); withdraw(which, handHome, range(p, d, e), object.userData.handPose || 'grip', q); }
      return p >= b && p <= c;
    };
    stateInfo.activeTool = null; stateInfo.eggOwner = f.eggLocation === 'none' ? 'shell' : f.eggLocation; stateInfo.plateOwner = f.plateLocation;
    Object.entries(tools).forEach(([key, o]) => { o.visible = true; setTransform(o, homes[key].p, homes[key].q); o.userData.owner = 'counter'; }); tongs.userData.setOpen(.75); pepper.userData.cap.rotation.y = 0;
    oilStream.visible = false; grains.visible = false; cheeseStrings.forEach(o => o.visible = false); cutHalves.forEach(o => o.visible = false);
    for (let i = 0; i < breads.length; i++) {
      const breadOrder = s.orders[i === 0 ? 0 : i < 3 ? 1 : 2], food = breadOrder?.food || breadOrder?.finalFood;
      setTransform(breads[i], breadHomes[i]); breads[i].visible = true; breads[i].userData.setDoneness(...(food?.toasts?.[i === 2 ? 1 : 0]?.sides || food?.toastSides || [0, 0]));
    }
    plates.forEach((o, i) => { o.visible = true; setTransform(o, i ? anchors.sparePlates.clone().add(V(0, (2 - i) * .008, 0)) : plateBase); });
    egg.visible = false; setTransform(egg, anchors.pan); wholeEgg.visible = true; setTransform(wholeEgg, anchors.egg); wholeEgg.scale.set(1, 1.30, 1);
    shells.forEach(o => { o.visible = false; o.userData.owner = 'intact-egg'; }); cheese.visible = true; setTransform(cheese, anchors.cheese); tomato.visible = true; setTransform(tomato, anchors.tomato); tomato.scale.set(1.08, .91, 1);
    slices.forEach(o => o.visible = false); basil.forEach((o, i) => { o.visible = true; setTransform(o, basilHomes[i], qEuler(.1, i * 1.7, .12)); });
    butter.forEach((o, i) => { o.visible = true; setTransform(o, butterHomes[i]); });
    const outgoingPlatePosition = i => {
      if (options.platePoses?.[i]?.position) return point(options.platePoses[i].position);
      if (s.orders[i].deliveredAt != null) return options.tablePositions?.[i] ? point(options.tablePositions[i]) : V((i - 1) * 1.5, .762, -4.2);
      return anchors.pass.clone();
    };
    // A completed dish stays on its actual plate while the chef starts another
    // order. Pass, carried and delivered poses all come from the service lane.
    s.orders.forEach((previous, i) => {
      if (i >= index) return;
      const food = previous.finalFood || previous.food || {}, prepared = previous.handoffAt != null;
      const dish = outgoingPlatePosition(i);
      plates[i].visible = prepared; plates[i].position.copy(dish);
      const bIndex = i === 0 ? 0 : i === 1 ? 1 : 3;
      breads[bIndex].visible = prepared; breads[bIndex].position.copy(dish).add(V(0, .0045, 0)); breads[bIndex].userData.setDoneness(...(food.toastSides || [0, 0]));
      if (food.toastSide === 1) { breads[bIndex].quaternion.copy(qEuler(0, 0, Math.PI)); breads[bIndex].position.y += i === 1 ? .045 + .0055 * (1 - clamp(food.cheeseMelt || 0) * .28) : .022; }
      if (i === 0) { wholeEgg.visible = food.eggLocation === 'none'; egg.visible = prepared; egg.position.copy(dish).add(V(0, .0255, 0)); egg.userData.setDoneness(food.eggDoneness || .8); stateInfo.eggOwner = prepared ? 'toast' : food.eggLocation; }
      if (i === 1) { breads[2].visible = prepared; breads[2].position.copy(dish).add(V(0, .034, 0)); breads[2].userData.setDoneness(...(food.toastSides || [0, 0])); cheese.visible = prepared; cheese.position.copy(dish).add(V(0, .029, 0)); }
      if (food.butter > 0 || food.butterFilm > 0) butter[i].visible = false;
    });
    const platePose = options.platePoses?.[index]?.position || options.platePosition;
    const currentPlate = platePose ? point(platePose) : plateBase.clone();
    // New plates come from the visible stack while the next customer approaches.
    if (index > 0 && active && id === 'arrival') {
      const source = anchors.sparePlates.clone().add(V(0, (2 - index) * .008, 0)), q = plateHandQ(1), edge = plateContact(1);
      currentPlate.copy(carryPath(source, plateBase, range(p, .18, .66), .11));
      if (p < .18) reach('right', source.clone().add(edge), range(p, 0, .18), 'plate', q);
      else if (p < .66) pinchAt('right', currentPlate.clone().add(edge), q, 'plate');
      else if (p < .92) withdraw('right', pinchWrist('right', plateBase.clone().add(edge), q, 'plate'), range(p, .66, .92), 'plate', q);
    }
    plates[index].position.copy(currentPlate);
    const breadIndex = menu === 'egg' ? 0 : menu === 'cheese' ? 1 : 3, bread = breads[breadIndex], breadSource = breadHomes[breadIndex];
    const platedBread = currentPlate.clone().add(V(0, .0045, 0));
    const toasted = f.toastLocation === 'grill' || f.toastLocation === 'hand' || f.toastLocation === 'plate';
    const flipQ = f.toastSide === 1 ? qEuler(Math.PI, 0, 0) : qEuler();
    const cheeseThickness = .0055 * (1 - clamp(f.cheeseMelt) * .28), cheeseOffset = .0225 + cheeseThickness / 2, upperBreadOffset = .023 + cheeseThickness;
    const breadHeight = .022, slot = i => (menu === 'cheese' ? i ? anchors.grillRight : anchors.grillLeft : anchors.grill).clone().add(V(0, .0005, 0));
    if (menu !== 'cheese' && toasted) { bread.position.copy(f.toastLocation === 'grill' ? slot(0) : platedBread); bread.quaternion.copy(flipQ); if (f.toastSide === 1) bread.position.y += breadHeight; }
    bread.userData.setDoneness(...f.toastSides);
    if (menu === 'cheese') {
      for (let i = 0; i < 2; i++) {
        const food = f.toasts?.[i], slice = breads[1 + i], location = food?.location || 'basket', flipped = food?.side === 1;
        if (location !== 'basket') slice.position.copy(location === 'plate' ? platedBread : location === 'board' ? anchors.toastStaging : slot(i));
        slice.quaternion.copy(flipped ? qEuler(Math.PI) : IDENTITY); if (flipped && location !== 'basket') slice.position.y += breadHeight;
        slice.userData.setDoneness(...(food?.sides || f.toastSides));
      }
      if (f.cheeseAdded) cheese.position.copy((f.toasts?.[0]?.location === 'grill' ? slot(0) : platedBread)).add(V(0, cheeseOffset, 0));
    }
    const cookingSurface = menu === 'egg' ? anchors.pan : anchors.grill;
    const cookingFloor = cookingSurface.clone().add(V(0, menu === 'egg' ? -.003 : 0, 0));
    knobs.forEach((knob, i) => {
      const used = s.orders.some((o, j) => j < index && (o.menu === 'egg' ? 0 : 1) === i && o.food?.heat > 0);
      knob.rotation.z = used ? -.75 : 0;
    });
    if (active && id === 'heat_pan') {
      const knob = knobs[menu === 'egg' ? 0 : 1], turn = -.75 * smooth(range(p, .38, .65)), rotation = qEuler(0, 0, turn);
      const contact = knob.position.clone().add(KNOB_CONTACT.clone().applyQuaternion(rotation)), q = rotation.clone().multiply(KNOB_GRIP_Q);
      knob.rotation.z = turn;
      if (p < .30) reach('right', contact, range(p, 0, .30), 'knob', q);
      else if (p < .72) setHand('right', contact.clone().sub(handAnchor('right', 'knob').applyQuaternion(q)), 'knob', q);
      else {
        const release = range(p, .72, 1), start = contact.clone().sub(handAnchor('right', 'knob').applyQuaternion(q)), clear = start.clone().add(V(0, 0, .045)), rest = withdrawRest('right');
        // Slide the pinching pads off the protruding knob before the thumb
        // opens, so its relaxed sweep cannot brush through the appliance face.
        const wrist = release < .25 ? lerp(start, clear, release / .25) : benchWithdraw(clear, rest.p, range(release, .25, 1));
        setHand('right', wrist, 'knob', q.clone().slerp(rest.q, smooth(range(release, .55, 1))), 1 - smooth(range(release, .20, .55))); targets.right.active = release < .998; targets.right.releasing = true;
      }
    } else if (active && f.heat > 0) knobs[menu === 'egg' ? 0 : 1].rotation.z = -.75;
    if (active && id === 'oil_pan') {
      const rotation = qEuler(0, 0, 1.62), sweep = oilSweepPoint(menu, p);
      const pourGrip = sweep.clone().add(V(0, .185, 0)).sub(oil.userData.spout.clone().sub(oil.userData.grip).applyQuaternion(rotation));
      const pouring = offerTool('oil', pourGrip, rotation, .17, .42, .68, .90, 1);
      if (pouring && p > .46 && p < .66) { const start = oil.userData.spout.clone().applyQuaternion(oil.quaternion).add(oil.position); const end = sweep.clone().add(V(0, .0002, 0)); if (p < .52) end.lerp(start, 1 - range(p, .46, .52)); const delta = end.clone().sub(start); oilStream.visible = true; oilStream.position.copy(start).lerp(end, .5); oilStream.quaternion.setFromUnitVectors(Y, delta.clone().normalize()); oilStream.scale.y = delta.length(); }
    }
    const oilCount = s.orders.filter((o, i) => i < index && o.finalFood?.oilFilm > 0).length + (f.oilFilm > 0 ? 1 : 0);
    oil.userData.liquid.scale.y = 1 - oilCount * .075; oil.userData.liquid.position.y = .010 + .0545 * oil.userData.liquid.scale.y;
    const filmVisible = active && (f.oilFilm > 0 || f.butterFilm > 0), filmSpread = id === 'oil_pan' ? smooth(range(p, .52, .72)) : 1;
    oilFilm.position.copy(cookingFloor).add(V(0, .0002, 0)); oilFilm.visible = filmVisible && menu === 'egg'; oilFilm.scale.setScalar(.15 + .85 * filmSpread);
    grillOilFilm.position.copy(anchors.grill).add(V(0, .0003, 0)); grillOilFilm.visible = filmVisible && menu !== 'egg'; grillOilFilm.scale.set(.15 + .85 * filmSpread, 1, 1);
    const currentButter = butter[index];
    if (f.butter > .001) { currentButter.visible = true; currentButter.position.copy(cookingFloor).add(V(-.02, .009 * f.butter, .01)); currentButter.scale.set(1 + (1 - f.butter) * .4, Math.max(.04, f.butter), 1 + (1 - f.butter) * .4); }
    else if (f.butterFilm > 0) currentButter.visible = false;
    if (active && id === 'butter_pan') {
      const home = butterHomes[index], q = BUTTER_GRIP_Q.clone(), pinch = BUTTER_CONTACT.clone();
      const landing = cookingFloor.clone().add(V(-.020, .009, .010)), release = landing.clone().add(V(0, .075, 0));
      if (p < .18) reach('right', home.clone().add(pinch), p / .18, 'butter', q);
      else if (p < .50) {
        const travel = range(p, .18, .50);
        // The hand and the real pat turn together through the longer move
        // toward the grill. Return to the release frame before opening, so
        // the wrist follows the forearm without sliding off either pad.
        const turn = (menu === 'egg' ? 0 : .46) * smooth(range(travel, .12, .50)) * (1 - smooth(range(travel, .70, 1)));
        const rotation = qEuler(0, turn);
        currentButter.visible = true; currentButter.position.copy(carryPath(home, release, travel, .065)); currentButter.quaternion.copy(rotation);
        pinchAt('right', currentButter.position.clone().add(pinch.clone().applyQuaternion(rotation)), rotation.clone().multiply(q), 'butter');
      } else {
        // Release above the hot surface; only the pat falls the last 7.5 cm.
        if (p < .58) { currentButter.visible = true; const fall = range(p, .50, .58); currentButter.position.copy(release).lerp(landing, fall * fall); }
        withdraw('right', pinchWrist('right', release.clone().add(pinch), q, 'butter'), range(p, .50, .94), 'butter', q);
      }
    }
    if (menu === 'egg') {
      wholeEgg.visible = !active || f.eggLocation === 'none';
      egg.visible = active && f.eggLocation !== 'none'; egg.position.copy(f.eggLocation === 'toast' ? platedBread.clone().add(V(0, .021, 0)) : anchors.pan.clone().add(V(0, -.0045, 0))); egg.scale.set(1, 1, 1); egg.userData.setDoneness(f.eggDoneness);
      if (active && id === 'crack_egg') {
        const tap = anchors.pan.clone().add(V(-.0986, .060, -.0986));
        const aboveRim = tap.clone().add(V(0, .050, 0)), open = anchors.pan.clone().add(V(0, .126, .004));
        // Opposed palms cradle the shell from its sides. Both thumbs point to
        // the upper seam; the fingers wrap around the egg, never hang it from
        // two downward-facing fists. The same cup frame follows each half.
        // Fingers approach slightly downward while the palm clears the prep
        // bowl's lip. Level the same cup only after lifting the egg clear;
        // both hands then keep one rigid grip through the crack and opening.
        const pickupPitch = -.24 * (1 - smooth(range(p, .205, .25)));
        const handQ = (side, rotation = IDENTITY) => rotation.clone().multiply(qEuler(pickupPitch)).multiply(qEuler(0, Math.PI, side * Math.PI / 2));
        const wristAt = (side, center, rotation = IDENTITY) => {
          const which = side < 0 ? 'left' : 'right', q = handQ(side, rotation);
          return center.clone().sub(handAnchor(which, 'egg').applyQuaternion(q));
        };
        const approachEgg = (which, side, center, t) => {
          const rest = reachRest(which, t), q = handQ(side);
          setHand(which, benchReach(rest.p, wristAt(side, center), t), 'egg', rest.q.clone().slerp(q, orientReach(t)), closeGrip(t));
          targets[which].thumbCurl = orientReach(t);
          targets[which].wristFreedom = 1 - smooth(range(t, .25, .65));
        };
        // One grip offset is used before and after pickup and splitting. The
        // whole shell meets the rim exactly when the crack contact is emitted.
        wholeEgg.position.copy(p < .32 ? carryPath(anchors.egg, aboveRim, range(p, .17, .32), .035) : lerp(aboveRim, tap, range(p, .32, .38)));
        wholeEgg.visible = p < .38;
        if (p < .17) approachEgg('right', 1, anchors.egg, range(p, 0, .17));
        else if (p < .38) setHand('right', wristAt(1, wholeEgg.position), 'egg', handQ(1));
        if (p >= .25 && p < .38) approachEgg('left', -1, wholeEgg.position, range(p, .25, .38));
        if (p >= .38) {
          const spread = smooth(range(p, .41, .68));
          const center = moveArc(tap, open, range(p, .38, .54), .020).add(V(0, .012 * smooth(range(p, .54, .68)), 0));
          shells.forEach((shell, i) => {
            const side = i ? 1 : -1, which = i ? 'right' : 'left';
            const held = center.clone().add(V(side * spread * .046, 0, 0));
            const release = shellRelease[i], dump = shellRestPositions[i];
            shell.visible = true;
            if (p < .86) shell.position.copy(moveArc(held, release, range(p, .68, .86), .055));
            else {
              const fall = clamp((p - .86) * s.phase.duration / shellDropSeconds[i]);
              shell.position.copy(release).lerp(dump, smooth(fall));
              shell.position.y = THREE.MathUtils.lerp(release.y, dump.y, fall * fall);
              shell.userData.owner = fall < 1 ? 'falling-to-bowl' : 'shell-bowl';
            }
            shell.quaternion.copy(qEuler(0, 0, side * spread * .60));
            if (p < .86) shell.userData.owner = `${which}-hand`;
            const wrist = wristAt(side, p < .86 ? shell.position : release, shell.quaternion), q = handQ(side, shell.quaternion);
            if (p < .86) setHand(which, wrist, 'egg', q);
            else withdraw(which, wrist, range(p, .86, 1), 'egg', q);
          });
        }
        const panContact = anchors.pan.clone().add(V(0, -.003 - .0015 * .85, 0));
        if (p >= .57 && p < .62) {
          const fall = range(p, .57, .62), shape = smooth(fall);
          const release = open.clone().add(V(0, .012 * smooth(range(.57, .54, .68)), 0));
          egg.visible = true; egg.position.copy(release).lerp(panContact, fall * fall);
          egg.scale.set(.44 + shape * .12, 1.20 - shape * .35, .44 + shape * .12);
          stateInfo.eggOwner = 'falling-from-shell';
        } else if (p >= .62) {
          const spread = smooth(range(p, .62, .75));
          egg.visible = true; egg.scale.set(.56 + spread * .44, .85 + spread * .15, .56 + spread * .44);
          egg.position.copy(panContact).setY(anchors.pan.y - .003 - .0015 * egg.scale.y);
        }
      } else if (f.eggLocation !== 'none') { wholeEgg.visible = false; restShells(); }
    } else if (index > 0 && s.orders[0].finalFood?.eggLocation !== 'none') { wholeEgg.visible = false; restShells(); }
    if (active && id === 'add_cheese') {
      const baseQ = qEuler(0, Math.PI * 2 - 1.95).multiply(qEuler(.35)), offset = V(-.018, 0, -.051);
      const target = slot(0).add(V(0, cheeseOffset, 0)), release = target.clone().add(V(0, .025, 0)), pivot = V(0, -.00275, .0525), peelQ = qEuler(.22);
      const peeled = anchors.cheese.clone().add(pivot).sub(pivot.clone().applyQuaternion(peelQ));
      if (p < .20) {
        cheese.quaternion.copy(qEuler(.22 * smooth(range(p, .14, .20))));
        // The far edge stays on its dish while the held corner peels upward.
        cheese.position.copy(anchors.cheese).add(pivot).sub(pivot.clone().applyQuaternion(cheese.quaternion));
        const q = cheese.quaternion.clone().multiply(baseQ), contact = offset.clone().applyQuaternion(cheese.quaternion).add(cheese.position);
        // Form the pinch outside the lifted edge, then slide it around the
        // slice. A vertical descent would pass the lower finger through food.
        const outside = V(0, 0, -.030).applyQuaternion(cheese.quaternion);
        if (p < .18) {
          reach('right', contact.clone().add(outside), range(p, 0, .18), 'cheese', q);
          targets.right.curl = smooth(range(p, .09, .135));
          // Closing the fingers outside the slice does not load the pinch.
          // Keep the empty wrist relaxed while the body approaches, then
          // settle the exact frame before the pads enter the lifted edge.
          targets.right.wristFreedom = 1 - smooth(range(p, .14, .18));
        } else pinchAt('right', contact.clone().addScaledVector(outside, 1 - smooth(range(p, .18, .20))), q, 'cheese');
      } else if (p <= .64) {
        const travel = range(p, .20, .64); cheese.position.copy(carryPath(peeled, release, travel, .09)); cheese.quaternion.copy(peelQ).slerp(IDENTITY, smooth(range(travel, .18, .65)));
        pinchAt('right', offset.clone().applyQuaternion(cheese.quaternion).add(cheese.position), cheese.quaternion.clone().multiply(baseQ), 'cheese');
      } else {
        const letGo = .646, fall = range(p, letGo, .66), edgeWrist = pinchWrist('right', release.clone().add(offset), baseQ, 'cheese'), clearWrist = edgeWrist.clone().add(V(0, 0, -.030));
        cheese.position.copy(release).lerp(target, fall * fall); cheese.quaternion.identity();
        // Slip the lower finger out from the edge before gravity carries the
        // slice past it; unfolding beneath a falling slice would cut through it.
        if (p < letGo) setHand('right', lerp(edgeWrist, clearWrist, range(p, .64, letGo)), 'cheese', baseQ);
        else withdraw('right', clearWrist, range(p, letGo, 1), 'cheese', baseQ);
      }
    }
    if (active && id === 'assemble_cheese') {
      const q = BREAD_ASSEMBLY_Q.clone(), offset = V(.051, .0155, .057), source = anchors.toastStaging, target = platedBread.clone().add(V(0, upperBreadOffset, 0));
      const floor = carryPath(source, target, range(p, .18, .78), .10);
      breads[2].position.copy(floor).add(V(0, .022, 0)); breads[2].quaternion.copy(qEuler(Math.PI));
      if (p < .18) reach('right', source.clone().add(offset), range(p, 0, .18), 'bread', q);
      else if (p <= .78) pinchAt('right', floor.clone().add(offset), q, 'bread');
      else withdraw('right', pinchWrist('right', target.clone().add(offset), q, 'bread'), range(p, .78, 1), 'bread', q);
    }
    if (active && id === 'toast_down') {
      const pair = menu === 'cheese', q = BREAD_GRIP_Q.clone(), offset = V(.051, .01595, .057);
      const moves = pair ? [{ i: 1, pick: .12, land: .34 }, { i: 2, pick: .56, land: .78 }] : [{ i: breadIndex, pick: .16, land: .60 }];
      moves.forEach((move, i) => { breads[move.i].position.copy(carryPath(breadHomes[move.i], slot(i), range(p, move.pick, move.land), .085)); breads[move.i].quaternion.identity(); });
      const first = moves[0], last = moves[moves.length - 1];
      if (p < first.pick) reach('right', breadHomes[first.i].clone().add(offset), range(p, 0, first.pick), 'bread', q);
      else {
        const moving = moves.find(move => p >= move.pick && p <= move.land);
        if (moving) pinchAt('right', breads[moving.i].position.clone().add(offset), q, 'bread');
        else if (pair && p < moves[1].pick) {
          const from = pinchWrist('right', slot(0).add(offset), q, 'bread'), to = pinchWrist('right', breadHomes[2].clone().add(offset), q, 'bread'), t = range(p, first.land, moves[1].pick);
          setHand('right', carryPath(from, to, t, .07), 'bread', q, t < .25 ? 1 - smooth(t / .25) : closeGrip(t)); targets.right.freeCurl = t < .38 ? 1 - smooth(range(t, .18, .38)) : closeGrip(t);
        } else withdraw('right', pinchWrist('right', slot(moves.length - 1).add(offset), q, 'bread'), range(p, last.land, 1), 'bread', q);
      }
    }
    if (active && ['flip_toast', 'toast_plate'].includes(id)) {
      const pair = menu === 'cheese', flipping = id === 'flip_toast', home = homes.tongs;
      const moves = pair ? (flipping ? [{ i: 1, lift: .16, land: .32 }, { i: 2, lift: .62, land: .78 }] : [{ i: 1, lift: .18, land: .38 }, { i: 2, lift: .62, land: .84 }]) : [{ i: breadIndex, lift: flipping ? .30 : .34, land: flipping ? .57 : .78 }];
      const centers = moves.map((move, i) => {
        const t = range(p, move.lift, move.land), destination = i ? anchors.toastStaging : platedBread;
        const center = flipping ? slot(i).add(V(0, .011 + Math.sin(smooth(t) * Math.PI) * .080, 0)) : carryPath(slot(i).add(V(0, .011, 0)), destination.clone().add(V(0, .011, 0)), t, .080);
        const angle = flipping ? smooth(t) * Math.PI : Math.PI;
        breads[move.i].quaternion.copy(qEuler(angle)); breads[move.i].position.copy(center).sub(V(0, .011, 0).applyQuaternion(breads[move.i].quaternion));
        return center;
      });
      const jawOffset = V(0, 0, .010), first = moves[0], last = moves[moves.length - 1], toolPick = pair ? .07 : .12, returnAt = .96;
      const atJaw = (center, q = IDENTITY) => ({ p: center.clone().sub(jawOffset.clone().applyQuaternion(q)), q: q.clone() });
      let pose;
      if (p < first.lift) {
        const t = range(p, toolPick, first.lift), destination = atJaw(centers[0]);
        pose = { p: carryPath(home.p, destination.p, t, .10), q: home.q.clone().slerp(destination.q, smooth(range(t, .22, .78))) };
      } else {
        const movingIndex = moves.findIndex(move => p >= move.lift && p <= move.land);
        if (movingIndex >= 0) {
          const move = moves[movingIndex], t = range(p, move.lift, move.land);
          // The jaws roll the bread about their shared side-to-side contact
          // axis. The handle stays above the grille throughout the small wrist
          // follow-through; a 180-degree wrist roll used to put it under the hob.
          pose = atJaw(centers[movingIndex], qEuler(flipping ? -.12 * Math.sin(t * Math.PI) : 0));
        } else if (pair && p < moves[1].lift) {
          const from = atJaw(centers[0]), to = atJaw(centers[1]), t = range(p, first.land, moves[1].lift);
          pose = { p: carryPath(from.p, to.p, t, .10), q: qEuler() };
        } else {
          const from = atJaw(centers[centers.length - 1]), t = range(p, last.land, returnAt), travel = cruiseEase(t), returning = from.p.clone().lerp(home.p, travel); returning.y += Math.sin(travel * Math.PI) * .09;
          pose = { p: returning, q: from.q.clone().slerp(home.q, smooth(t)) };
        }
      }
      setTransform(tongs, pose.p, pose.q); tongs.userData.owner = p >= toolPick && p < returnAt ? 'chef' : 'counter';
      const closure = Math.max(...moves.map(move => smooth(range(p, move.lift - .035, move.lift)) * (1 - smooth(range(p, move.land, move.land + .035)))));
      tongs.userData.setOpen(.82 - .42 * closure);
      if (p < toolPick) { setTransform(tongs, home.p, home.q); reachTool('right', tongs, p / toolPick); }
      else if (p < returnAt) { gripHand('right', tongs); stateInfo.activeTool = 'tongs'; }
      else withdraw('right', toolWrist(tongs), range(p, returnAt, 1), 'tongs', toolHandQ(tongs), toolGripStrength(tongs));
    }
    if (menu === 'cheese' && f.cheeseAdded && !f.cheeseAssembled && id !== 'add_cheese') {
      const floor = bread.position.clone().add(V(0, .011, 0).applyQuaternion(bread.quaternion)).add(V(0, -.011, 0));
      cheese.position.copy(floor).add(V(0, cheeseOffset, 0)); cheese.quaternion.identity(); cheese.scale.y = cheeseThickness / .0055;
    }
    if (menu === 'cheese' && f.cheeseAdded) cheese.scale.set(1 + clamp(f.cheeseMelt) * .04, cheeseThickness / .0055, 1 + clamp(f.cheeseMelt) * .04);
    if (menu === 'cheese' && f.cheeseAssembled && id !== 'assemble_cheese') {
      bread.position.copy(platedBread).add(V(0, .022, 0)); bread.quaternion.copy(qEuler(Math.PI));
      breads[2].position.copy(platedBread).add(V(0, upperBreadOffset + .022, 0)); breads[2].quaternion.copy(qEuler(Math.PI));
      cheese.position.copy(platedBread).add(V(0, cheeseOffset, 0)); cheese.quaternion.identity(); cheese.scale.set(1 + clamp(f.cheeseMelt) * .04, 1 - clamp(f.cheeseMelt) * .28, 1 + clamp(f.cheeseMelt) * .04);
    }
    if (active && ['grip_turner', 'grip_retry', 'transfer_egg'].includes(id)) {
      const panGrip = pan.userData.handleGrip.clone().add(anchors.pan), approach = anchors.pan.clone().add(V(0, .053, .158));
      const panQ = qEuler(0, -.80 - Math.PI / 2).multiply(qEuler(Math.PI / 2));
      if (id === 'transfer_egg' && p > .40) withdraw('left', pinchWrist('left', panGrip, panQ, 'pan_handle'), range(p, .40, .52), 'pan_handle', panQ);
      else reach('left', panGrip, id === 'grip_turner' ? range(p, .45, .88) : 1, 'pan_handle', panQ);
      if (id === 'grip_turner' || id === 'grip_retry') {
        const grip = turner.userData.grip.clone().add(approach); const travel = id === 'grip_turner' ? range(p, .40, .88) : 1;
        if (id === 'grip_turner' && p < .40) reachTool('right', turner, p / .40);
        else { toolPose('turner', grip, qEuler(), travel); gripHand('right', turner); }
        if (id === 'grip_retry') { turner.rotation.z = Math.sin(p * Math.PI) * .08; }
      } else {
        const support = 46 / 132, lift = 52 / 132, place = 103 / 132, withdrawAt = 118 / 132;
        const panSupport = anchors.pan.clone().add(V(0, -.0027, 0)), landing = platedBread.clone().add(V(0, .0228, 0));
        if (p <= support) turner.position.copy(moveArc(approach, panSupport, p / support, .022));
        else if (p <= lift) turner.position.copy(panSupport);
        else if (p <= place) turner.position.copy(moveArc(panSupport, landing, range(p, lift, place), .080));
        else if (p <= withdrawAt) turner.position.copy(landing).add(V(0, -.0004 * range(p, place, withdrawAt), smooth(range(p, place, withdrawAt)) * .155));
        else { turner.position.copy(moveArc(landing.clone().add(V(0, -.0004, .155)), homes.turner.p, range(p, withdrawAt, .96), .07)); turner.quaternion.copy(qEuler().slerp(homes.turner.q, smooth(range(p, withdrawAt, .96)))); }
        if (p <= withdrawAt) turner.quaternion.identity(); turner.userData.owner = p < .96 ? 'chef' : 'counter'; stateInfo.activeTool = p < .96 ? 'turner' : null; if (p < .96) gripHand('right', turner); else withdraw('right', toolWrist(turner), range(p, .96, 1), 'turner', toolHandQ(turner));
        if (p >= support && p < lift) { egg.position.copy(anchors.pan).add(V(0, -.0045 + .0024 * smooth(range(p, support, lift)), 0)); }
        else if (p >= lift && p < place) { egg.position.copy(turner.position).add(V(0, .0006, 0)); egg.visible = true; stateInfo.eggOwner = 'turner'; }
        else if (p >= place) { egg.position.copy(platedBread).add(V(0, .0234 - .0024 * smooth(range(p, place, withdrawAt)), 0)); stateInfo.eggOwner = 'toast'; }
      }
    }
    if (active && menu === 'tomato') {
      const cutCenter = anchors.board.clone().add(V(.13, .032, 0));
      tomato.visible = f.tomatoCuts < 6;
      if (id === 'slice_tomato') {
        const holdQ = qEuler(0, Math.PI, -Math.PI / 2), holdOffset = V(0, .008, 0);
        if (p < .18) reach('left', anchors.tomato.clone().add(holdOffset), range(p, 0, .18), 'tomato', holdQ);
        tomato.position.copy(carryPath(anchors.tomato, cutCenter, range(p, .18, .30), .065));
        if (p >= .18 && p < .30) pinchAt('left', tomato.position.clone().add(holdOffset), holdQ, 'tomato');
        else if (p >= .30 && p <= .90) pinchAt('left', cutCenter.clone().add(holdOffset), holdQ, 'tomato');
        const homeGrip = knife.userData.grip.clone().applyQuaternion(homes.knife.q).add(homes.knife.p);
        const stroke = p < .46 ? .07 : p <= .86 ? Math.abs(Math.sin((p - .46) / .08 * Math.PI)) * .068 : .07 * smooth(range(p, .86, .92));
        const knifePoint = anchors.board.clone().add(V(.16 - f.tomatoCuts * .009, stroke, 0));
        // The left hand puts the tomato on the board before the right hand
        // takes the knife. Simultaneous pantry/rear-edge reaches pulled the
        // two wrists almost 80 cm apart in depth and forced the torso to jump.
        if (p >= .30 && p < .40) reachTool('right', knife, range(p, .30, .40));
        else if (p >= .40 && p < .95) { const travel = p < .46 ? range(p, .40, .46) : p < .88 ? 1 : 1 - range(p, .88, .95); const grip = knife.userData.grip.clone().add(knifePoint); toolPose('knife', grip, qEuler(), travel); gripHand('right', knife); stateInfo.activeTool = 'knife'; }
        else if (p >= .95) withdraw('right', toolWrist(knife), range(p, .95, 1), 'knife', toolHandQ(knife));
        if (p > .90) withdraw('left', pinchWrist('left', cutCenter.clone().add(holdOffset), holdQ, 'tomato'), range(p, .90, 1), 'tomato', holdQ);
      } else if (f.tomatoCuts > 0) tomato.position.copy(cutCenter);
      if (f.tomatoCuts > 0) { tomato.scale.set((1 - f.tomatoCuts / 6) * 1.08, .91, 1); tomato.position.x -= f.tomatoCuts * .005; }
      slices.forEach((slice, i) => {
        slice.visible = i < f.tomatoCuts;
        const source = anchors.board.clone().add(V(.17 - i * .010, .030, 0));
        const target = platedBread.clone().add(V((i % 2 - .5) * .040, .0225 + Math.floor(i / 2) * .001, (Math.floor(i / 2) - 1) * .032));
        const start = .07 + i * .135, end = start + .115, releaseAt = end - .026, moving = id === 'assemble_tomato';
        const hover = target.clone().add(V(0, .018, 0)), t = moving ? range(p, start, releaseAt) : f.tomatoPlated ? 1 : 0;
        slice.position.copy(carryPath(source, moving ? hover : target, t, .09));
        if (moving && p >= releaseAt) { const fall = range(p, releaseAt, end); slice.position.copy(hover).lerp(target, fall * fall); }
        slice.quaternion.copy(qEuler(0, 0, (i % 2 ? -1 : 1) * Math.PI / 2).slerp(qEuler(), smooth(t)));
        if (moving) {
          const side = i % 2 ? -1 : 1, which = side < 0 ? 'left' : 'right', aroundRim = qEuler(0, -side * .28), baseQ = aroundRim.clone().multiply(qEuler(0, -side * Math.PI / 2)).multiply(qEuler(-.16));
          const localContact = V(0, .0038, -.0348).applyQuaternion(aroundRim), sourceQ = qEuler(0, 0, side * Math.PI / 2), handQ = slice.quaternion.clone().multiply(baseQ), begin = i > 1 ? start - .155 : Math.max(0, start - .115);
          const sourceWrist = pinchWrist(which, localContact.clone().applyQuaternion(sourceQ).add(source), sourceQ.clone().multiply(baseQ), 'slice');
          const previous = i > 1 ? pinchWrist(which, platedBread.clone().add(V(((i - 2) % 2 - .5) * .040, .0405 + Math.floor((i - 2) / 2) * .001, (Math.floor((i - 2) / 2) - 1) * .032)).add(localContact), baseQ, 'slice') : reachRest(which, range(p, begin, start)).p;
          if (p >= begin && p < start) {
            const approach = range(p, begin, start); setHand(which, i > 1 ? carryPath(previous, sourceWrist, approach, .095) : benchReach(previous, sourceWrist, approach), 'slice', (i > 1 ? baseQ : phaseRest[which].q).clone().slerp(sourceQ.clone().multiply(baseQ), orientReach(approach)), closeGrip(approach)); targets[which].reachAnchor.copy(sourceWrist); targets[which].lookAt.copy(source);
          } else if (p >= start && p <= releaseAt) pinchAt(which, localContact.clone().applyQuaternion(slice.quaternion).add(slice.position), handQ, 'slice');
          else if (p > releaseAt && (p <= end || i >= 4)) {
            const released = pinchWrist(which, hover.clone().add(localContact), baseQ, 'slice');
            // Let the thin slice settle the last 18 mm while the fingertips
            // open above the toast; they never have to pass through the bread.
            if (i >= 4) withdraw(which, released, range(p, releaseAt, 1), 'slice', baseQ);
            else setHand(which, released, 'slice', baseQ, 1 - smooth(range(p, releaseAt, end)));
          }
        }
      });
    }
    if (active && id === 'cut_cheese') {
      const homeGrip = knife.userData.grip.clone().applyQuaternion(homes.knife.q).add(homes.knife.p);
      const stroke = .065 * (1 - smooth(range(p, .25, .45)));
      const knifePoint = platedBread.clone().add(V(0, .001 + stroke, 0));
      if (p < .13) reachTool('right', knife, p / .13);
      else if (p < .65) { toolPose('knife', knife.userData.grip.clone().add(knifePoint), qEuler(), p < .25 ? range(p, .13, .25) : p < .50 ? 1 : 1 - range(p, .50, .65)); gripHand('right', knife); stateInfo.activeTool = 'knife'; }
      if (p < .65) reach('left', platedBread.clone().add(V(-.060, .041, .010)), range(p, .05, .22), 'pinch', qEuler(0, Math.PI / 2));
    }
    if (menu === 'cheese' && f.cheeseCut) {
      bread.visible = false; breads[2].visible = false; cheese.visible = false;
      const spread = id === 'cut_cheese' ? .032 * smooth(range(p, .73, .87)) : .032;
      cutHalves.forEach((half, i) => { const side = i ? 1 : -1; half.visible = true; half.position.copy(platedBread).add(V(side * spread / 2, 0, 0)); half.children[1].position.y = cheeseOffset; half.children[1].scale.y = cheeseThickness / .0055; half.children[2].position.y = upperBreadOffset; });
      if (id === 'cut_cheese' && p >= .65) {
        for (const [which, side] of [['left', -1], ['right', 1]]) {
          const q = qEuler(0, -side * Math.PI / 2), target = pinchWrist(which, platedBread.clone().add(V(side * (.060 + spread / 2), .041, .010)), q);
          if (side > 0 && p < .73) { const homeQ = toolHandQ(knife), from = toolWrist(knife); setHand(which, carryPath(from, target, range(p, .65, .73), .04), 'pinch', homeQ.clone().slerp(q, smooth(range(p, .65, .73)))); }
          else if (p < .93) setHand(which, target, 'pinch', q);
          else withdraw(which, target, range(p, .93, 1), 'rest', q);
        }
        cheeseStrings.forEach((o, i) => { const a = platedBread.clone().add(V(-spread / 2, .024, (i - 1) * .025)), b = a.clone().add(V(spread, 0, 0)); o.visible = p < .87; o.position.copy(a).lerp(b, .5); o.quaternion.setFromUnitVectors(Y, V(1, 0, 0)); o.scale.set(1 - smooth(range(p, .82, .87)) * .7, Math.max(.001, spread), 1 - smooth(range(p, .82, .87)) * .7); });
      }
    }
    if (active && id === 'garnish') {
      const handQ = toolHandQ(salt), saltHomeWrist = toolWrist(salt), pepperHomeWrist = toolWrist(pepper);
      const saltSource = salt.userData.grip.clone().add(homes.salt.p), pepperSource = pepper.userData.grip.clone().add(homes.pepper.p);
      const saltGrip = platedBread.clone().add(V(-.027, .17, .005)), pepperGrip = platedBread.clone().add(V(.024, .17, -.003));
      const grinding = smooth(range(p, .48, .52)), capTurn = p >= .48 && p <= .52 ? Math.sin(grinding * Math.PI) * .32 : 0;
      // Each source-to-source handoff is a continuous reach; the condiment is
      // released at its own home before the hand travels to the next object.
      if (p < .12) reachTool('right', salt, range(p, 0, .12));
      else if (p < .37) {
        const t = p < .23 ? range(p, .12, .23) : p < .30 ? 1 : 1 - range(p, .30, .37);
        toolPose('salt', saltGrip, qEuler(.12, 0, 2.05 + Math.sin(s.time * 15) * .045), t); gripHand('right', salt); stateInfo.activeTool = 'salt';
      } else if (p < .43) {
        const t = range(p, .37, .43), offset = V(.085, .025, .125);
        const from = saltHomeWrist.clone().add(offset), to = pepperHomeWrist.clone().add(offset);
        const wrist = t < .20 ? saltHomeWrist : t < .42 ? lerp(saltHomeWrist, from, range(t, .20, .42)) : t < .65 ? lerp(from, to, range(t, .42, .65)) : lerp(to, pepperHomeWrist, range(t, .65, .84));
        const pose = t < .50 ? 'salt' : 'pepper', curl = t < .20 ? 1 - smooth(range(t, 0, .20)) : smooth(range(t, .84, 1));
        setHand('right', wrist, pose, handQ, curl);
        // The pose changes only while every digit is relaxed; the thumb
        // prepares the next opposition out in the clear, away from both jars.
        targets.right.thumbCurl = t < .50 ? 1 - smooth(range(t, .24, .42)) : smooth(range(t, .52, .72));
      } else if (p < .58) {
        const t = p < .48 ? range(p, .43, .48) : p < .52 ? 1 : 1 - range(p, .52, .58);
        toolPose('pepper', pepperGrip, qEuler(), t); gripHand('right', pepper); stateInfo.activeTool = 'pepper';
        if (p >= .48 && p <= .52) pepper.userData.cap.rotation.y = capTurn;
      } else if (menu !== 'tomato') withdraw('right', pepperHomeWrist, range(p, .58, .84), 'pepper', toolHandQ(pepper));
      const capRotation = qEuler(0, capTurn, 0), capQ = pepper.quaternion.clone().multiply(capRotation).multiply(PEPPER_CAP_Q);
      const capPoint = PEPPER_CAP_CONTACT.clone().applyQuaternion(capRotation).add(pepper.userData.cap.position).applyQuaternion(pepper.quaternion).add(pepper.position);
      if (p > .52) { capQ.copy(PEPPER_CAP_Q); capPoint.copy(pepperGrip).sub(pepper.userData.grip).add(pepper.userData.cap.position).add(PEPPER_CAP_CONTACT); }
      const capWrist = capPoint.clone().sub(handAnchor('left', 'pepper_cap').applyQuaternion(capQ));
      if (p >= .38 && p < .48) { const t = range(p, .38, .48), rest = reachRest('left', t); setHand('left', benchReach(rest.p, capWrist, t), 'pepper_cap', rest.q.clone().slerp(capQ, orientReach(t)), closeGrip(t)); targets.left.thumbCurl = orientReach(t); targets.left.wristFreedom = 1 - smooth(range(t, .25, .65)); }
      else if (p >= .48 && p < .52) setHand('left', capWrist, 'pepper_cap', capQ);
      else if (p >= .52) withdraw('left', capWrist, range(p, .52, menu === 'tomato' ? .58 : .79), 'pepper_cap', capQ);
      grains.visible = p >= .235 && p <= .31 || p >= .48 && p <= .535;
      if (grains.visible) {
        const fromSalt = p < .37, source = fromSalt ? V(0, .113, 0).applyQuaternion(salt.quaternion).add(salt.position) : pepper.position.clone();
        const colorMode = fromSalt ? 'salt' : 'pepper';
        if (colorMode !== grainColorMode) {
          grainColorMode = colorMode;
          for (let i = 0; i < grains.count; i++) grains.setColorAt(i, grainColors[colorMode]);
          grains.instanceColor.needsUpdate = true;
        }
        const m = new THREE.Matrix4(); for (let i = 0; i < 28; i++) { const life = (s.time * 4 + i / 28) % 1, end = platedBread.clone().add(V(Math.sin(i * 2.4) * .035, menu === 'egg' ? .043 : .033, Math.cos(i * 1.9) * .033)); m.compose(source.clone().lerp(end, life), qEuler(i, i * 2, i * 3), V(1, 1, 1)); grains.setMatrixAt(i, m); } grains.instanceMatrix.needsUpdate = true;
      }
    }
    if (active && menu === 'tomato') {
      if (id === 'garnish') {
        const bundle = sampleBasilBundle(p, currentPlate, anchors.basil), q = qEuler(0, Math.PI), lift = .014 * smooth(range(p, .65, .70)), contact = point(bundle.handContact).add(V(0, lift, 0));
        basil.forEach((leaf, i) => { const fall = range(p, BASIL_PLACEMENTS[i] - .020, BASIL_PLACEMENTS[i]); leaf.position.copy(point(bundle.positions[i])).add(V(0, p < BASIL_PLACEMENTS[i] ? lift * (1 - fall * fall) : 0, 0)); leaf.quaternion.copy(qEuler(.1, i * 1.7, .12).slerp(qEuler(0, i * 1.8, 0), smooth(range(p, .65, BASIL_PLACEMENTS[i])))); });
        if (p >= .58 && p < .65) {
          const from = toolWrist(pepper), source = point(sampleBasilBundle(.65, currentPlate, anchors.basil).handContact), target = pinchWrist('right', source, q, 'basil'), t = range(p, .58, .65);
          setHand('right', carryPath(from, target, t, .065), 'basil', toolHandQ(pepper).slerp(q, orientReach(t)), closeGrip(t));
        } else if (p >= .65 && p <= .93) {
          const release = BASIL_PLACEMENTS.reduce((amount, at) => Math.max(amount, Math.sin(Math.PI * range(p, at - .020, at))), 0);
          setHand('right', pinchWrist('right', contact, q, 'basil'), 'basil', q, 1 - .18 * release); targets.right.freeCurl = 1;
        } else if (p > .93) withdraw('right', pinchWrist('right', contact, q, 'basil'), range(p, .93, 1), 'basil', q);
      } else basil.forEach((leaf, i) => {
        if (f.basilLeaves > i || f.basilPicked) { leaf.position.copy(platedBread).add(V((i - 1) * .025, .031 + i * .0008, Math.sin(i * 2.4) * .018)); leaf.quaternion.copy(qEuler(0, i * 1.8, 0)); }
      });
    }
    if (active && (id === 'lift_plate' || id === 'serve_plate')) {
      for (const [which, side] of [['left', -1], ['right', 1]]) {
        const q = plateHandQ(side), wrist = pinchWrist(which, currentPlate.clone().add(plateContact(side)), q, 'plate');
        if (id === 'lift_plate' && p < .40) { const t = range(p, 0, .40), rest = reachRest(which, t); setHand(which, plateApproach(which, rest.p, wrist, t), 'plate', rest.q.clone().slerp(q, orientReach(t)), smooth(range(t, .30, .78))); targets[which].wristFreedom = 1 - smooth(range(t, .25, .65)); }
        else if (id === 'serve_plate' && p > .86) withdraw(which, wrist, range(p, .86, 1), 'plate', q);
        else setHand(which, wrist, 'plate', q);
      }
    }
    if (active && options.ticketPosition && ['accept_order', 'clip_ticket', 'read_recipe'].includes(id)) {
      for (const [which, side] of [['left', -1], ['right', 1]]) {
        const contact = options.ticketGrips?.[which] ? point(options.ticketGrips[which]) : point(options.ticketPosition).add(V(side * .077, 0, .005));
        const q = options.ticketHandQuaternions?.[which]?.clone() || qEuler(-Math.PI / 2, 0, side > 0 ? Math.PI : 0);
        const wrist = pinchWrist(which, contact, q, 'paper');
        if (id === 'accept_order') {
          const t = which === 'left' ? range(p, .08, .55) : range(p, .55, .90), rest = reachRest(which, t);
          setHand(which, benchReach(rest.p, wrist, t), 'paper', rest.q.clone().slerp(q, orientReach(t)), closeGrip(t)); targets[which].active = t > 0;
          targets[which].wristFreedom = 1 - smooth(range(t, .25, .65));
          targets[which].reachAnchor.copy(wrist); targets[which].lookAt.copy(contact);
        } else if (id === 'clip_ticket' && p > .64) withdraw(which, wrist, range(p, .64, .92), 'paper', q);
        else if (options.ticketHeld) setHand(which, wrist, 'paper', q);
      }
    }
    if (options.serverCarrying) { targets.left = phaseRest.left; targets.right = phaseRest.right; }
    if (expired) {
      // Guests may need another 9–13 seconds to leave the room. Physical
      // cleanup still takes 2.2 seconds and remains finished in later phases.
      const cleanupProgress = id === 'cleanup' ? clamp(s.phase.elapsed / 2.2) : 1;
      const dump = V(1.88, .96, .20), t = range(cleanupProgress, .1, .65), discarded = cleanupProgress >= .72;
      plates[index].position.copy(moveArc(currentPlate, dump, t, .08)); plates[index].visible = !discarded;
      const delta = plates[index].position.clone().sub(currentPlate); if (f.toastLocation !== 'board') bread.position.add(delta); if (menu === 'egg' && f.eggLocation === 'toast') egg.position.add(delta);
      if (menu === 'cheese' && f.cheeseAssembled) { cheese.position.add(delta); breads[2].position.add(delta); cutHalves.forEach(o => o.position.add(delta)); }
      if (menu === 'tomato') { if (f.tomatoPlated) slices.forEach(o => o.position.add(delta)); basil.forEach((o, i) => { if (f.basilPicked || i < f.basilLeaves) o.position.add(delta); }); }
      if (discarded) {
        bread.visible = false; oilFilm.visible = false; if (f.butter > 0 || f.butterFilm > 0) currentButter.visible = false;
        if (menu === 'egg') egg.visible = false;
        if (menu === 'cheese') { cheese.visible = false; breads[2].visible = false; cutHalves.forEach(o => o.visible = false); }
        if (menu === 'tomato') { if (f.tomatoTaken) tomato.visible = false; slices.forEach(o => o.visible = false); basil.forEach((o, i) => { if (f.basilPicked || i < f.basilLeaves) o.visible = false; }); }
      }
    }
    // Preserve the cut sandwich after the subsequent tomato order begins.
    if (index > 1 && s.orders[1]?.handoffAt != null && s.orders[1]?.finalFood?.cheeseCut) {
      const dish = outgoingPlatePosition(1), thickness = .0055 * (1 - clamp(s.orders[1].finalFood.cheeseMelt || 0) * .28);
      breads[1].visible = breads[2].visible = cheese.visible = false;
      cutHalves.forEach((half, i) => { half.visible = true; half.position.copy(dish).add(V((i ? 1 : -1) * .016, .0045, 0)); half.children[1].position.y = .0225 + thickness / 2; half.children[1].scale.y = thickness / .0055; half.children[2].position.y = .023 + thickness; });
    }
    cutMaterialLinks.forEach(([source, target]) => { target.color.copy(source.color); });
    left.group.visible = active && targets.left.active && targets.left.p.distanceTo(phaseRest.left.p) > .009; right.group.visible = active && targets.right.active && targets.right.p.distanceTo(phaseRest.right.p) > .009;
    for (const [name, arm] of [['left', left], ['right', right]]) {
      const target = targets[name];
      arm.place(target.p, target.q, target.pose, target.curl, { ...armOptions, wristFreedom: target.wristFreedom || 0 }, target.freeCurl ?? target.curl, target.thumbCurl ?? target.curl);
    }
    lastTargets = targets; refreshMotionFrame();
    Object.assign(frameOwner, { index, breadIndex, id, p, f, orders: s.orders });
    group.updateMatrixWorld(true);
    return motionFrame;
  }
  function diagnostics() {
    // Inventory snapshots are needed for an audit, not for every render frame.
    // Keep their array/record allocation outside the animation hot path.
    const { index, breadIndex, id, p, f, orders } = frameOwner;
    stateInfo.stock = { bread: breads.filter((b, i) => b.position.distanceTo(breadHomes[i]) < .01).length, butter: butter.filter((b, i) => b.visible && b.position.distanceTo(butterHomes[i]) < .01).length, egg: wholeEgg.visible && wholeEgg.position.distanceTo(anchors.egg) < .01 ? 1 : 0, basil: basil.filter((b, i) => b.position.distanceTo(basilHomes[i]) < .01).length };
    stateInfo.held = Object.entries(tools).filter(([, o]) => o.userData.owner === 'chef').map(([key]) => key);
    const item = (id, object, owner) => ({ id, uuid: object.uuid, owner, position: object.position.toArray(), visible: object.visible });
    stateInfo.items = [
      ...Object.entries(tools).map(([key, object]) => item(key, object, object.userData.owner)),
      ...breads.map((object, i) => item('bread-' + i, object, object.position.distanceTo(breadHomes[i]) < .01 ? 'bread-basket' : i < breadIndex ? 'served-dish' : id === 'toast_down' || id === 'toast_plate' || id === 'flip_toast' ? 'chef' : f.toastLocation)),
      ...butter.map((object, i) => item('butter-' + i, object, object.position.distanceTo(butterHomes[i]) < .01 ? 'butter-dish' : id === 'butter_pan' && p < .58 ? 'chef' : i === 0 ? 'pan' : 'grill')),
      ...plates.map((object, i) => item('plate-' + i, object, i < index ? orders[i].food?.plateLocation || (orders[i].deliveredAt != null ? 'table' : 'pass') : i > index ? 'plate-stack' : f.plateLocation)),
      item('egg-shell', wholeEgg, wholeEgg.position.distanceTo(anchors.egg) < .01 ? 'egg-bowl' : 'chef'),
      ...shells.map((shell, i) => item(`egg-shell-${i ? 'right' : 'left'}`, shell, shell.userData.owner)),
      item('egg-contents', egg, stateInfo.eggOwner),
      item('cheese', cheese, cheese.position.distanceTo(anchors.cheese) < .01 ? 'cheese-dish' : 'sandwich'),
      item('tomato', tomato, tomato.position.distanceTo(anchors.tomato) < .01 ? 'tomato-bowl' : id === 'slice_tomato' && p < .30 ? 'chef' : 'board'),
      ...basil.map((object, i) => item('basil-' + i, object, object.position.distanceTo(basilHomes[i]) < .01 ? 'basil-plant' : f.basilLeaves > i ? 'plate' : 'chef')),
    ];
    let meshes = 0, triangles = 0, skinnedMeshes = 0; group.traverse(o => { if (o.isMesh) { meshes++; if (o.isSkinnedMesh) skinnedMeshes++; triangles += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
    const activeGrips = {};
    for (const [name, arm] of [['left', left], ['right', right]]) if (arm.group.visible) activeGrips[name] = { wrist: arm.hand.position.toArray(), pose: arm.hand.userData.poseKind, ...arm.group.userData.joints };
    return { meshes, triangles, skinnedMeshes, activeGrips, ...JSON.parse(JSON.stringify(stateInfo)), anchors: Object.fromEntries(Object.entries(anchors).map(([key, value]) => [key, value.toArray()])) };
  }
  function dispose() { const geometries = new Set(), materials = new Set(), textures = new Set(); group.traverse(o => { if (!o.isMesh) return; geometries.add(o.geometry); for (const m of Array.isArray(o.material) ? o.material : [o.material]) { materials.add(m); if (m.map) textures.add(m.map); } }); geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose()); }
  return { group, staticGroup, movableGroup, anchors, update, reframeArms, diagnostics, dispose, objects: { pan, knobs, plates, breads, egg, wholeEgg, shells, bowls: { egg: eggBowl, shells: shellBowl, tomato: tomatoBowl }, butter, cheese, tomato, slices, basil, oilFilm, grillOilFilm, ...tools, leftHand: left.hand, rightHand: right.hand, leftArm: left.group, rightArm: right.group } };
}

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const smooth = n => { n = clamp(n); return n * n * (3 - 2 * n); };
const range = (p, a, b) => clamp((p - a) / (b - a));
const lerp = (a, b, t) => a.clone().lerp(b, smooth(t));
const Y = V(0, 1, 0), Z = V(0, 0, 1), IDENTITY = new THREE.Quaternion();
const qEuler = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));
const point = p => p?.isVector3 ? p.clone() : V(...p);
const mat = (color, roughness = .55, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });

export const KITCHEN_ANCHORS = Object.freeze({
  pan: [-.35, 1.005, -.12], grill: [-1, 1.005, -.15], board: [.50, .975, -.10],
  plate: [.48, .977, .02], pass: [1.45, .952, -.38],
  oil: [-.08, .947, -.48], salt: [.15, .949, -.48], pepper: [.33, .95, -.48],
  bread: [-1.48, .9775, -.43], egg: [-.76, .9825, -.48], butter: [-.43, .977, -.48],
  cheese: [.62, .96475, -.49], tomato: [.96, .9845, -.47], basil: [1.23, 1.08, -.49],
  turner: [.20, .9623, .23], knife: [.84, .9595, .23], tongs: [-.98, .967, .17],
  shells: [-1.10, .985, -.53], sparePlates: [1.79, .952, .07],
});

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

/** A deformable hand: wrist, four three-joint fingers and an opposed thumb. */
function createHand(armSide) {
  // The canonical fingers point along +Z; wrists turn them toward the worktop
  // (-Z). Mirror the local rig so thumbs remain on the inside of both hands.
  const side = -armSide;
  const root = new THREE.Group(); root.name = armSide < 0 ? 'Chef left hand · skinned' : 'Chef right hand · skinned';
  const skin = new THREE.MeshPhysicalMaterial({ color: '#b98768', roughness: .59, metalness: 0, clearcoat: .045 });
  const nails = mat('#ceaa92', .42);
  const bones = [], parts = [], fingerJoints = [];
  const wrist = new THREE.Bone(); wrist.name = 'wrist'; bones.push(wrist);
  const append = (geometry, bone, parentBone = bone, transform = new THREE.Matrix4()) => {
    const g = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(transform);
    const skinIndex = new Uint16Array(g.attributes.position.count * 4), skinWeight = new Float32Array(skinIndex.length);
    for (let i = 0; i < g.attributes.position.count; i++) {
      skinIndex[i * 4] = bones.indexOf(bone); skinIndex[i * 4 + 1] = bones.indexOf(parentBone);
      skinWeight[i * 4] = parentBone === bone ? 1 : .93; skinWeight[i * 4 + 1] = parentBone === bone ? 0 : .07;
    }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4)); parts.push(g);
  };
  const transform = (p, rot = qEuler(), scale = V(1, 1, 1)) => new THREE.Matrix4().compose(p, rot, scale);
  append(new RoundedBoxGeometry(.077, .026, .081, 4, .012), wrist, wrist, transform(V(0, 0, .040)));
  append(new THREE.SphereGeometry(1, 16, 10), wrist, wrist, transform(V(-side * .025, -.001, .024), qEuler(), V(.021, .014, .032)));
  append(new THREE.CylinderGeometry(.021, .023, .041, 16), wrist, wrist, transform(V(0, 0, -.014), qEuler(Math.PI / 2)));
  const lengths = [[.034, .023, .018], [.037, .025, .019], [.035, .023, .018], [.028, .020, .016]];
  for (let i = 0; i < 4; i++) {
    const joints = []; let parent = wrist;
    lengths[i].forEach((length, j) => {
      const bone = new THREE.Bone(); bone.name = 'finger-' + i + '-' + j;
      bone.position.copy(j ? V(0, 0, lengths[i][j - 1]) : V((-.027 + i * .018) * side, -.001, .069 - Math.abs(i - 1.25) * .003));
      parent.add(bone); bones.push(bone); joints.push(bone); parent = bone;
      wrist.updateMatrixWorld(true);
      const r = .0079 - i * .00038 - j * .00042;
      const local = transform(V(0, 0, length / 2), qEuler(Math.PI / 2));
      append(new THREE.CapsuleGeometry(r, Math.max(.002, length - 2 * r), 5, 10), bone, j ? joints[j - 1] : wrist, bone.matrixWorld.clone().multiply(local));
      if (j === 2) {
        const n = ellipsoid(.006, [.79, .14, 1.11], nails, [0, r + .0004, length * .60], bone, 12);
        n.name = 'fingernail';
      }
    }); fingerJoints.push(joints);
  }
  const thumb = new THREE.Bone(); thumb.name = 'thumb-opposition'; thumb.position.set(-.035 * side, -.004, .022); thumb.rotation.y = -side * .90; wrist.add(thumb); bones.push(thumb);
  const thumbTip = new THREE.Bone(); thumbTip.name = 'thumb-tip'; thumbTip.position.z = .034; thumb.add(thumbTip); bones.push(thumbTip); wrist.updateMatrixWorld(true);
  append(new THREE.CapsuleGeometry(.010, .018, 5, 10), thumb, wrist, thumb.matrixWorld.clone().multiply(transform(V(0, 0, .018), qEuler(Math.PI / 2))));
  append(new THREE.CapsuleGeometry(.009, .011, 5, 10), thumbTip, thumb, thumbTip.matrixWorld.clone().multiply(transform(V(0, 0, .0135), qEuler(Math.PI / 2))));
  ellipsoid(.007, [.8, .15, 1.1], nails, [0, .009, .018], thumbTip, 12);
  const geometry = mergeGeometries(parts, false); parts.forEach(g => g.dispose());
  const hand = new THREE.SkinnedMesh(geometry, skin); hand.name = 'Continuous skinned hand surface'; hand.add(wrist); hand.bind(new THREE.Skeleton(bones)); hand.castShadow = true; hand.receiveShadow = true; hand.frustumCulled = false; root.add(hand);
  root.userData.pose = (kind = 'rest', amount = 1) => {
    const curls = kind === 'grip' ? [.90, 1.18, 1.22, 1.20] : kind === 'pinch' ? [.60, .34, .39, .46] : kind === 'support' ? [.12, .16, .20, .24] : [.10, .16, .22, .27];
    fingerJoints.forEach((chain, i) => chain.forEach((bone, j) => { bone.rotation.x = curls[i] * amount * (j === 0 ? .67 : .95); if (!j) bone.rotation.y = (i - 1.4) * .022 * side; }));
    thumb.rotation.y = side * THREE.MathUtils.lerp(-.92, kind === 'grip' ? -.39 : kind === 'pinch' ? -.43 : -.92, amount);
    thumb.rotation.x = THREE.MathUtils.lerp(.14, kind === 'grip' ? .60 : kind === 'pinch' ? .61 : .14, amount);
    thumb.rotation.z = side * THREE.MathUtils.lerp(.13, kind === 'support' ? -.25 : .13, amount);
    thumbTip.rotation.x = THREE.MathUtils.lerp(.12, kind === 'grip' ? .82 : kind === 'pinch' ? .78 : .12, amount);
  };
  root.userData.pose(); root.userData.skeleton = hand.skeleton; return root;
}

function createArm(side) {
  const group = new THREE.Group(); group.name = side < 0 ? 'Chef left arm' : 'Chef right arm';
  const linen = mat('#b4aa8b', .94), cuffMaterial = mat('#dfd6be', .92), skin = mat('#b98768', .59);
  const upper = mesh(new THREE.CylinderGeometry(.037, .051, 1, 18), linen, null, group);
  const lower = mesh(new THREE.CylinderGeometry(.025, .038, 1, 18), linen, null, group);
  const elbowJoint = ellipsoid(.038, [1, 1, 1], linen, null, group, 18);
  const cuff = cylinder(.027, .030, .032, cuffMaterial, null, group, 18);
  const wristSkin = cylinder(.0215, .024, .047, skin, null, group, 16);
  const seam = cylinder(.0278, .028, .002, mat('#918b73', .95), null, group, 18);
  const hand = createHand(side); group.add(hand);
  let lastElbow = V();
  const between = (m, a, b) => { const d = b.clone().sub(a); m.position.copy(a).lerp(b, .5); m.quaternion.setFromUnitVectors(Y, d.clone().normalize()); m.scale.set(1, d.length(), 1); };
  const place = (wrist, quaternion, kind, curl = 1, options = {}) => {
    hand.position.copy(wrist); hand.quaternion.copy(quaternion); hand.userData.pose(kind, curl);
    const camera = options.cameraPosition ? point(options.cameraPosition) : V(wrist.x, 1.64, 1.10);
    const view = options.cameraTarget ? point(options.cameraTarget).sub(camera).normalize() : V(0, -.45, -1).normalize();
    const lateral = view.clone().cross(Y).normalize();
    // The 25 cm forearm and 28 cm upper arm retain human proportions. A sleeve
    // continues toward the camera beyond the visible shoulder, so a first-person
    // view never exposes a severed arm cap when the camera changes station.
    const bodyShoulder = camera.clone().addScaledVector(lateral, side * .26).add(V(0, -.48, .13));
    const toShoulder = bodyShoulder.clone().sub(wrist);
    const shoulder = wrist.clone().addScaledVector(toShoulder.normalize(), Math.min(.49, wrist.distanceTo(bodyShoulder)));
    const direction = wrist.clone().sub(shoulder), distance = Math.max(.04, direction.length()); direction.normalize();
    const upperLength = .28, foreLength = .25;
    const along = (upperLength * upperLength - foreLength * foreLength + distance * distance) / (2 * distance);
    const bend = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
    const pole = V(side * .66, -.78, .22); pole.addScaledVector(direction, -pole.dot(direction)).normalize();
    const elbow = shoulder.clone().addScaledVector(direction, along).addScaledVector(pole, bend); lastElbow.copy(elbow);
    // Never extrapolate toward the lens: the sleeve ends below the lower field
    // of view. Perspective must not turn a near-plane sleeve into a giant cone.
    between(upper, elbow, bodyShoulder); between(lower, wrist, elbow); elbowJoint.position.copy(elbow);
    const axis = elbow.clone().sub(wrist).normalize();
    cuff.position.copy(wrist).addScaledVector(axis, .037); cuff.quaternion.setFromUnitVectors(Y, axis);
    wristSkin.position.copy(wrist).addScaledVector(axis, .012); wristSkin.quaternion.copy(cuff.quaternion);
    seam.position.copy(cuff.position).addScaledVector(axis, .015); seam.quaternion.copy(cuff.quaternion);
  };
  return { group, hand, place, elbow: lastElbow };
}

function makePlate() {
  const g = new THREE.Group(); g.name = 'Thrown porcelain plate · 25 cm';
  const ceramic = mat('#e7e0cc', .25, { metalness: .03 });
  g.add(lathe([[0, .004], [.074, .004], [.092, .006], [.116, .014], [.127, .016], [.129, .014], [.125, .010], [.095, 0], [.040, -.002], [.038, 0], [0, .002]], ceramic, 56));
  const line = mesh(new THREE.TorusGeometry(.122, .00085, 5, 56), mat('#6a7958', .36), [0, .0145, 0], g); line.rotation.x = Math.PI / 2;
  return g;
}
function makeBowl(radius = .068, color = '#d8dbc9') {
  const g = new THREE.Group(); const ceramic = mat(color, .31);
  g.add(lathe([[0, .004], [radius * .54, .004], [radius * .73, .021], [radius, .050], [radius * 1.03, .052], [radius * 1.05, .049], [radius * .83, .017], [radius * .57, 0], [0, 0]], ceramic, 36));
  return g;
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
  g.userData.handleGrip = V(0, .024, .245).applyAxisAngle(Y, -.80); return g;
}
function makeTurner() {
  const g = new THREE.Group(); g.name = 'Slotted steel turner';
  const steel = mat('#b6bdb3', .27, { metalness: .92 });
  const shape = new THREE.Shape(); shape.moveTo(-.046, -.040); shape.lineTo(.046, -.040); shape.lineTo(.040, .040); shape.lineTo(-.040, .040); shape.closePath();
  for (let i = 0; i < 5; i++) { const x = -.029 + i * .0145, hole = new THREE.Path(); hole.moveTo(x - .003, -.027); hole.lineTo(x - .003, .027); hole.lineTo(x + .003, .027); hole.lineTo(x + .003, -.027); hole.closePath(); shape.holes.push(hole); }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: .0018, bevelEnabled: true, bevelSize: .00045, bevelThickness: .0003, bevelSegments: 1, steps: 1 }); geo.rotateX(-Math.PI / 2); mesh(geo, steel, [0, 0, 0], g);
  tube([[0, .006, .035], [0, .012, .09], [0, .02, .135]], .003, steel, g);
  box(.022, .015, .105, mat('#775237', .67), .006, [0, .020, .17], g);
  for (const z of [.14, .20]) cylinder(.0028, .0028, .016, steel, [0, .020, z], g, 10);
  g.userData.grip = V(0, .020, .169); return g;
}
function makeKnife() {
  const g = new THREE.Group(); g.name = 'Chef knife · honed steel';
  const steel = mat('#c4ccc6', .23, { metalness: .93 });
  const shape = new THREE.Shape(); shape.moveTo(-.078, .001); shape.quadraticCurveTo(-.066, .031, -.052, .040); shape.lineTo(.027, .040); shape.lineTo(.036, .005); shape.lineTo(-.078, .001);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: .0017, bevelEnabled: true, bevelSegments: 1, bevelSize: .0004, bevelThickness: .0003 }); geo.rotateY(Math.PI / 2);
  mesh(geo, steel, [0, 0, 0], g);
  box(.018, .022, .091, mat('#493a2e', .59), .005, [0, .026, .083], g);
  for (const z of [.055, .090, .117]) { const rivet = cylinder(.0026, .0026, .019, steel, [0, .026, z], g, 10); rivet.rotation.z = Math.PI / 2; }
  g.userData.grip = V(0, .028, .084); return g;
}
function makeTongs() {
  const g = new THREE.Group(); g.name = 'Spring tongs · silicone tips';
  const steel = mat('#aeb8af', .30, { metalness: .87 }), silicone = mat('#334c41', .9);
  const arms = [];
  for (const side of [-1, 1]) { const pivot = new THREE.Group(); pivot.position.z = .165; g.add(pivot); box(.008, .007, .16, steel, .002, [side * .008, 0, -.08], pivot); const jaw = box(.025, .014, .042, silicone, .006, [side * .009, 0, -.165], pivot); jaw.rotation.y = side * .10; arms.push(pivot); }
  const spring = mesh(new THREE.TorusGeometry(.009, .0025, 5, 18, Math.PI), steel, [0, 0, .166], g); spring.rotation.x = Math.PI / 2;
  g.userData.setOpen = amount => arms.forEach((a, i) => a.rotation.y = (i ? -1 : 1) * (.10 + amount * .22)); g.userData.setOpen(.75); g.userData.grip = V(0, .005, .145); return g;
}
function makeOil() {
  const g = new THREE.Group(); g.name = 'Olive oil bottle · reusable';
  const glass = new THREE.MeshPhysicalMaterial({ color: '#68824b', roughness: .18, metalness: .03, transparent: true, opacity: .62, transmission: .12, thickness: .005 });
  g.add(lathe([[0, .003], [.035, .003], [.038, .010], [.038, .132], [.025, .164], [.012, .174], [.012, .212], [.010, .214], [.008, .207], [.008, .171], [.031, .132], [.031, .011], [0, .011]], glass, 36));
  const liquid = cylinder(.031, .031, .109, mat('#9c9d28', .24, { transparent: true, opacity: .86 }), [0, .0645, 0], g, 32);
  cylinder(.014, .014, .018, mat('#555c44', .42), [0, .202, 0], g, 24);
  const spout = cylinder(.004, .005, .036, mat('#aaa795', .25, { metalness: .91 }), [0, .226, 0], g, 14); spout.rotation.z = .22;
  tag(g, 'OLIVE', 'EXTRA VIRGIN', [0, .090, .0385], [.061, .068], '#e9dfb9', '#46573a');
  g.userData.grip = V(0, .111, 0); g.userData.spout = V(-.004, .244, 0); g.userData.liquid = liquid; return g;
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
  g.userData.grip = V(0, .067, 0); g.userData.cap = cap; return g;
}

export function createChefKitchen() {
  const group = new THREE.Group(); group.name = 'Chef kitchen · working pantry and articulated hands';
  const staticGroup = new THREE.Group(); staticGroup.name = 'Fixed cooking appliances and containers';
  const movableGroup = new THREE.Group(); movableGroup.name = 'Movable pantry, tools, hands and food'; movableGroup.userData.movable = true;
  group.add(staticGroup, movableGroup);
  const anchors = Object.fromEntries(Object.entries(KITCHEN_ANCHORS).map(([key, value]) => [key, point(value)]));
  const wood = mat('#c99f69', .78), steel = mat('#83968c', .37, { metalness: .78 }), stone = mat('#c5c4ac', .88);
  const plateBase = anchors.plate.clone();
  box(.38, .043, .34, mat('#3d5147', .5, { metalness: .48 }), .012, anchors.pan.clone().add(V(0, -.0335, 0)), staticGroup);
  const hobRing = mesh(new THREE.TorusGeometry(.104, .0015, 5, 52), mat('#878c74', .45), anchors.pan.clone().add(V(0, -.0135, 0)), staticGroup); hobRing.rotation.x = Math.PI / 2;
  box(.38, .046, .31, mat('#444b3c', .47, { metalness: .55 }), .012, anchors.grill.clone().add(V(0, -.032, 0)), staticGroup);
  box(.30, .008, .25, mat('#2c332d', .75, { metalness: .45 }), .005, anchors.grill.clone().add(V(0, -.005, 0)), staticGroup);
  for (let i = 0; i < 15; i++) box(.004, .0025, .232, mat('#596254', .5, { metalness: .65 }), .001, anchors.grill.clone().add(V((i - 7) * .018, -.00125, 0)), staticGroup);
  for (const a of [anchors.pan, anchors.grill]) { const knob = cylinder(.014, .014, .012, steel, a.clone().add(V(.12, -.026, .165)), staticGroup, 20); knob.rotation.x = Math.PI / 2; box(.002, .007, .002, mat('#e3ddc5'), .0004, knob.position.clone().add(V(0, 0, .007)), staticGroup); }
  box(.57, .025, .38, wood, .015, anchors.board.clone().add(V(.04, -.0125, .01)), staticGroup);
  for (let i = 0; i < 11; i++) { const groove = box(.0010, .00015, .338, mat('#a98150', .82), .00005, anchors.board.clone().add(V((i - 5) * .046 + .04, .00015, .01)), staticGroup); groove.castShadow = false; }
  // The pantry containers remain in place when their contents leave.
  const basket = new THREE.Group(); basket.position.set(anchors.bread.x, .950, anchors.bread.z); staticGroup.add(basket);
  box(.225, .018, .16, mat('#9c7849', .92), .016, [0, .009, 0], basket);
  for (const z of [-.077, .077]) { box(.225, .048, .009, mat('#b3905b', .9), .004, [0, .029, z], basket); for (let i = 0; i < 12; i++) box(.005, .047, .011, mat('#d0ac73', .93), .002, [(i - 5.5) * .018, .029, z], basket); }
  box(.208, .004, .145, mat('#e7dec6', .98), .002, [0, .025, 0], basket);
  const eggBowl = makeBowl(.070, '#d0d8c4'); eggBowl.position.set(anchors.egg.x, .95, anchors.egg.z); eggBowl.scale.y = .65; staticGroup.add(eggBowl);
  const shellBowl = makeBowl(.071, '#9aa899'); shellBowl.position.set(anchors.shells.x, .95, anchors.shells.z); staticGroup.add(shellBowl);
  const butterDish = new THREE.Group(); butterDish.position.set(anchors.butter.x, .95, anchors.butter.z); staticGroup.add(butterDish);
  box(.15, .014, .10, mat('#e3dfca', .3), .011, [0, .007, 0], butterDish); box(.137, .006, .088, mat('#c9cdb8', .5), .004, [0, .015, 0], butterDish);
  const cheeseDish = box(.13, .012, .13, mat('#e3dfca', .3), .006, [anchors.cheese.x, .956, anchors.cheese.z], staticGroup);
  const tomatoBowl = makeBowl(.074, '#c6aa82'); tomatoBowl.position.set(anchors.tomato.x, .95, anchors.tomato.z); tomatoBowl.scale.y = .65; staticGroup.add(tomatoBowl);
  const basilPot = new THREE.Group(); basilPot.position.set(anchors.basil.x, .95, anchors.basil.z); staticGroup.add(basilPot);
  basilPot.add(lathe([[.029, 0], [.040, .077], [.044, .079], [.044, .068], [.035, .064], [.026, .004]], mat('#9c6344', .91), 28)); cylinder(.036, .036, .003, mat('#3c3a28', .98), [0, .069, 0], basilPot);
  const green = mat('#536d39', .83); for (let i = 0; i < 7; i++) { const a = i * 2.4, stemTop = V(Math.sin(a) * .028, .105 + (i % 3) * .015, Math.cos(a) * .028); tube([[0, .070, 0], [Math.sin(a) * .013, .090, Math.cos(a) * .013], stemTop], .0011, green, basilPot); const leaf = makeLeaf(i); leaf.position.copy(stemTop); leaf.rotation.set(.2, a, .15); basilPot.add(leaf); }
  const utensilRest = box(.12, .012, .06, stone, .008, [.23, .956, .235], staticGroup);
  const knifeRest = box(.10, .009, .06, stone, .006, [.84, .955, .24], staticGroup);
  const tongsRest = box(.08, .01, .09, stone, .006, [anchors.tongs.x, .955, .20], staticGroup);
  const pan = makePan(); pan.position.copy(anchors.pan); staticGroup.add(pan);
  const oil = makeOil(), salt = makeSeasoner(), pepper = makeSeasoner(true), turner = makeTurner(), knife = makeKnife(), tongs = makeTongs();
  const tools = { oil, salt, pepper, turner, knife, tongs };
  const homes = { oil: { p: anchors.oil, q: qEuler() }, salt: { p: anchors.salt, q: qEuler() }, pepper: { p: anchors.pepper, q: qEuler() }, turner: { p: anchors.turner, q: qEuler(0, Math.PI / 2) }, knife: { p: anchors.knife, q: qEuler(0, Math.PI / 2, Math.PI / 2) }, tongs: { p: anchors.tongs, q: qEuler(0, -.15) } };
  Object.entries(tools).forEach(([key, o]) => { movableGroup.add(o); setTransform(o, homes[key].p, homes[key].q); o.userData.owner = 'counter'; });
  const breads = [31, 45, 61, 83].map(makeBread); breads.forEach(o => movableGroup.add(o));
  const breadHomes = breads.map((_, i) => anchors.bread.clone().add(V((i % 2 ? 1 : -1) * .018, (3 - i) * .023, 0)));
  const plates = Array.from({ length: 3 }, makePlate); plates.forEach(o => movableGroup.add(o));
  const egg = makeEgg(); movableGroup.add(egg); egg.visible = false;
  const wholeEgg = ellipsoid(.023, [1, 1.30, 1], mat('#dac6a6', .78), anchors.egg, movableGroup, 26); wholeEgg.name = 'Whole egg from pantry';
  const shells = [-1, 1].map(side => { const g = new THREE.Group(); g.name = 'Cracked eggshell half'; const outer = new THREE.SphereGeometry(.023, 24, 16, 0, Math.PI, 0, Math.PI); outer.scale(1, 1.3, 1); outer.rotateY(side < 0 ? Math.PI / 2 : -Math.PI / 2); mesh(outer, mat('#d9c4a5', .8, { side: THREE.DoubleSide }), null, g); const inner = outer.clone().scale(.945, .945, .945); mesh(inner, mat('#f1e5d0', .87, { side: THREE.BackSide }), null, g); movableGroup.add(g); return g; });
  const butter = [0, 1, 2].map(i => { const o = box(.026, .018, .025, new THREE.MeshPhysicalMaterial({ color: '#e9cb6e', roughness: .43, clearcoat: .08 }), .004, null, movableGroup); o.name = 'Butter portion ' + (i + 1); return o; });
  const butterHomes = butter.map((_, i) => anchors.butter.clone().add(V((i - 1) * .037, 0, 0)));
  const cheese = box(.097, .0055, .105, mat('#e9b239', .48), .003, anchors.cheese, movableGroup); cheese.name = 'Cheddar from pantry';
  const tomato = ellipsoid(.035, [1.08, .91, 1.0], mat('#c94d32', .36), anchors.tomato, movableGroup, 30); tomato.name = 'Whole ripe tomato';
  const tomatoCrown = new THREE.Group(); for (let i = 0; i < 5; i++) { const leaf = makeLeaf(i); leaf.scale.set(.50, .5, .50); leaf.rotation.y = i * Math.PI * 2 / 5; tomatoCrown.add(leaf); } tomatoCrown.position.y = .032; tomato.add(tomatoCrown);
  const slices = Array.from({ length: 6 }, (_, i) => { const o = makeTomatoSlice(i); movableGroup.add(o); return o; });
  const basil = Array.from({ length: 3 }, (_, i) => { const o = makeLeaf(i); o.name = 'Picked basil leaf ' + (i + 1); movableGroup.add(o); return o; });
  const basilHomes = basil.map((_, i) => anchors.basil.clone().add(V((i - 1) * .024, .015 + i * .012, (i % 2) * .02)));
  basilHomes.forEach((home, i) => { const petiole = V(0, .003, .019).applyQuaternion(qEuler(.1, i * 1.7, .12)).add(home); tube([anchors.basil.clone().setY(1.019), home.clone().lerp(anchors.basil.clone().setY(1.019), .45), petiole], .0011, green, staticGroup); });
  const left = createArm(-1), right = createArm(1); movableGroup.add(left.group, right.group);
  const oilFilm = mesh(new THREE.CircleGeometry(.088, 48), mat('#c7aa45', .18, { transparent: true, opacity: .19, metalness: .12, depthWrite: false }), anchors.pan.clone().add(V(0, -.0029, 0)), movableGroup); oilFilm.rotation.x = -Math.PI / 2;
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
    return { left: { p: V(camera.x - .18, .89, Math.max(.43, camera.z - .17)), q: qEuler(0, Math.PI - .22), pose: 'rest', curl: .5, active: false }, right: { p: V(camera.x + .18, .89, Math.max(.43, camera.z - .17)), q: qEuler(0, Math.PI + .22), pose: 'rest', curl: .5, active: false } };
  };
  const stateInfo = { activeTool: null, eggOwner: 'shell', plateOwner: 'counter', stock: {}, held: [], items: [] };

  function update(s, dt = 1 / 60, options = {}) {
    const id = s.phase.id, p = s.phase.progress, f = s.food, index = s.index, order = s.currentOrder, ready = s.status === 'ready';
    const active = !ready, menu = order.menu, expired = order.outcome === 'expired';
    const targets = restTargets(options);
    const setHand = (which, position, pose = 'grip', quaternion = qEuler(0, Math.PI), strength = 1) => { targets[which] = { p: position.clone(), q: quaternion.clone(), pose, curl: strength, active: true }; };
    const gripHand = (which, object, pose = 'grip', q = null, weight = 1) => {
      q ||= object.quaternion.clone().multiply(qEuler(0, Math.PI));
      const localGrip = object.userData.grip || V(); const grip = localGrip.clone().applyQuaternion(object.quaternion).add(object.position);
      const wrist = grip.clone().sub(V(0, -.014, .071).applyQuaternion(q)); setHand(which, wrist, pose, q, weight); return wrist;
    };
    const reach = (which, grip, t, pose = 'grip', q = qEuler(0, Math.PI)) => {
      const rest = restTargets(options)[which], target = grip.clone().sub(V(0, -.014, .071).applyQuaternion(q));
      setHand(which, moveArc(rest.p, target, t, .045), pose, rest.q.clone().slerp(q, smooth(t)), smooth(t));
    };
    const withdraw = (which, start, t, pose = 'rest', q = qEuler(0, Math.PI)) => {
      const rest = restTargets(options)[which], exit = V(start.x, .83, Math.max(.48, start.z + .28)); setHand(which, moveArc(start, exit, t, .025), pose, q.clone().slerp(rest.q, smooth(t)), 1 - smooth(t)); targets[which].active = t < .998;
    };
    const toolPose = (key, gripPosition, rotation, t) => {
      const object = tools[key], home = homes[key], q = home.q.clone().slerp(rotation, smooth(t));
      const homeGrip = object.userData.grip.clone().applyQuaternion(home.q).add(home.p);
      const desiredGrip = moveArc(homeGrip, gripPosition, t, .055);
      object.quaternion.copy(q); object.position.copy(desiredGrip).sub(object.userData.grip.clone().applyQuaternion(q)); object.userData.owner = t > 0 ? 'chef' : 'counter';
      return object;
    };
    const offerTool = (key, gripPosition, rotation, a, b, c, d, e, which = 'right') => {
      const object = tools[key], home = homes[key]; const homeGrip = object.userData.grip.clone().applyQuaternion(home.q).add(home.p), handQ = home.q.clone().multiply(qEuler(0, Math.PI));
      if (p < a) { reach(which, homeGrip, p / a, 'grip', handQ); return false; }
      const travel = p < b ? range(p, a, b) : p < c ? 1 : p < d ? 1 - range(p, c, d) : 0;
      toolPose(key, gripPosition, rotation, travel);
      if (p < d) { gripHand(which, object); stateInfo.activeTool = key; }
      else { const q = handQ, handHome = homeGrip.clone().sub(V(0, -.014, .071).applyQuaternion(q)); withdraw(which, handHome, range(p, d, e), 'rest', q); }
      return p >= b && p <= c;
    };
    stateInfo.activeTool = null; stateInfo.eggOwner = f.eggLocation === 'none' ? 'shell' : f.eggLocation; stateInfo.plateOwner = f.plateLocation;
    Object.entries(tools).forEach(([key, o]) => { o.visible = true; setTransform(o, homes[key].p, homes[key].q); o.userData.owner = 'counter'; }); tongs.userData.setOpen(.75); pepper.userData.cap.rotation.y = 0;
    oilStream.visible = false; grains.visible = false; cheeseStrings.forEach(o => o.visible = false); cutHalves.forEach(o => o.visible = false);
    for (let i = 0; i < breads.length; i++) {
      const breadOrder = s.orders[i === 0 ? 0 : i < 3 ? 1 : 2], food = breadOrder?.food || breadOrder?.finalFood;
      setTransform(breads[i], breadHomes[i]); breads[i].visible = true; breads[i].userData.setDoneness(...(food?.toastSides || [0, 0]));
    }
    plates.forEach((o, i) => { o.visible = true; setTransform(o, i ? anchors.sparePlates.clone().add(V(0, (2 - i) * .008, 0)) : plateBase); });
    egg.visible = false; setTransform(egg, anchors.pan); wholeEgg.visible = true; setTransform(wholeEgg, anchors.egg); wholeEgg.scale.set(1, 1.30, 1);
    shells.forEach(o => o.visible = false); cheese.visible = true; setTransform(cheese, anchors.cheese); tomato.visible = true; setTransform(tomato, anchors.tomato); tomato.scale.set(1.08, .91, 1);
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
      const source = anchors.sparePlates.clone().add(V(0, (2 - index) * .008, 0)); currentPlate.copy(moveArc(source, plateBase, range(p, .18, .66), .11));
      if (p > .10 && p < .78) { const w = currentPlate.clone().add(V(.15, -.019, 0)); setHand('right', w, 'support', qEuler(0, -Math.PI / 2, Math.PI), smooth(range(p, .10, .18))); }
    }
    plates[index].position.copy(currentPlate);
    const breadIndex = menu === 'egg' ? 0 : menu === 'cheese' ? 1 : 3, bread = breads[breadIndex], breadSource = breadHomes[breadIndex];
    const platedBread = currentPlate.clone().add(V(0, .0045, 0));
    const toasted = f.toastLocation === 'grill' || f.toastLocation === 'hand' || f.toastLocation === 'plate';
    const flipQ = f.toastSide === 1 ? qEuler(0, 0, Math.PI) : qEuler();
    const cheeseThickness = .0055 * (1 - clamp(f.cheeseMelt) * .28), cheeseOffset = .0225 + cheeseThickness / 2, upperBreadOffset = .023 + cheeseThickness;
    const breadHeight = menu === 'cheese' ? .045 + cheeseThickness : .022;
    if (toasted) { bread.position.copy(f.toastLocation === 'grill' ? anchors.grill : platedBread); bread.quaternion.copy(flipQ); if (f.toastSide === 1) bread.position.y += breadHeight; }
    bread.userData.setDoneness(...f.toastSides);
    if (menu === 'cheese' && f.cheeseAssembled) { if (!toasted) bread.position.copy(platedBread); breads[2].position.copy(bread.position).add(V(0, upperBreadOffset, 0)); breads[2].quaternion.copy(bread.quaternion); breads[2].userData.setDoneness(...f.toastSides); cheese.position.copy(bread.position).add(V(0, cheeseOffset, 0)); }
    const cookingSurface = menu === 'egg' ? anchors.pan : anchors.grill;
    const cookingFloor = cookingSurface.clone().add(V(0, menu === 'egg' ? -.003 : 0, 0));
    if (active && id === 'heat_pan') {
      const knob = cookingSurface.clone().add(V(.12, -.025, .17)); const grasp = p < .35 ? range(p, 0, .35) : p < .70 ? 1 : 1 - range(p, .70, 1); reach('right', knob, grasp, 'pinch', qEuler(.25, Math.PI));
    }
    if (active && id === 'oil_pan') {
      const pourGrip = cookingSurface.clone().add(V(.12, .21, 0)); const pouring = offerTool('oil', pourGrip, qEuler(0, 0, 1.19), .17, .42, .68, .90, 1);
      if (pouring && p > .46 && p < .66) { const start = oil.userData.spout.clone().applyQuaternion(oil.quaternion).add(oil.position); const end = cookingFloor.clone().add(V(0, .0002, 0)); if (p < .52) end.lerp(start, 1 - range(p, .46, .52)); const delta = end.clone().sub(start); oilStream.visible = true; oilStream.position.copy(start).lerp(end, .5); oilStream.quaternion.setFromUnitVectors(Y, delta.clone().normalize()); oilStream.scale.y = delta.length(); }
    }
    const oilCount = s.orders.filter((o, i) => i < index && o.finalFood?.oilFilm > 0).length + (f.oilFilm > 0 ? 1 : 0);
    oil.userData.liquid.scale.y = 1 - oilCount * .075; oil.userData.liquid.position.y = .010 + .0545 * oil.userData.liquid.scale.y;
    oilFilm.position.copy(cookingFloor).add(V(0, .0001, 0)); oilFilm.visible = active && (f.oilFilm > 0 || f.butterFilm > 0); oilFilm.scale.setScalar(Math.max(.1, Math.sqrt(clamp((f.oilFilm || 0) * .7 + f.butterFilm * .3))));
    const currentButter = butter[index];
    if (f.butter > .001) { currentButter.visible = true; currentButter.position.copy(cookingFloor).add(V(-.02, .009 * f.butter, .01)); currentButter.scale.set(1 + (1 - f.butter) * .4, Math.max(.04, f.butter), 1 + (1 - f.butter) * .4); }
    else if (f.butterFilm > 0) currentButter.visible = false;
    if (active && id === 'butter_pan') {
      const home = butterHomes[index], grip = home.clone().add(V(0, .012, 0));
      if (p < .18) reach('right', grip, p / .18, 'pinch');
      else if (p < .58) { currentButter.visible = true; currentButter.position.copy(moveArc(home, cookingFloor.clone().add(V(-.02, .009, .01)), range(p, .18, .58), .13)); setHand('right', currentButter.position.clone().add(V(.025, .036, .070)), 'pinch', qEuler(.1, Math.PI + .25)); }
      else withdraw('right', cookingFloor.clone().add(V(.005, .047, .08)), range(p, .58, .94));
    }
    if (menu === 'egg') {
      wholeEgg.visible = !active || f.eggLocation === 'none';
      egg.visible = active && f.eggLocation !== 'none'; egg.position.copy(f.eggLocation === 'toast' ? platedBread.clone().add(V(0, .021, 0)) : anchors.pan.clone().add(V(0, -.0045, 0))); egg.scale.set(1, 1, 1); egg.userData.setDoneness(f.eggDoneness);
      if (active && id === 'crack_egg') {
        const tap = anchors.pan.clone().add(V(-.0986, .060, -.0986));
        const aboveRim = tap.clone().add(V(0, .050, 0)), open = anchors.pan.clone().add(V(0, .126, .004));
        const handQ = (side, rotation = IDENTITY) => rotation.clone().multiply(qEuler(.18, Math.PI + side * .27));
        const wristAt = (side, center, rotation = IDENTITY) => V(side * .046, .016, .066).applyQuaternion(rotation).add(center);
        const approachEgg = (which, side, center, t) => {
          const rest = restTargets(options)[which], q = handQ(side);
          setHand(which, moveArc(rest.p, wristAt(side, center), t, .035), 'pinch', rest.q.clone().slerp(q, smooth(t)), smooth(t));
        };
        // One grip offset is used before and after pickup and splitting. The
        // whole shell meets the rim exactly when the crack contact is emitted.
        wholeEgg.position.copy(p < .32 ? moveArc(anchors.egg, aboveRim, range(p, .17, .32), .052) : lerp(aboveRim, tap, range(p, .32, .38)));
        wholeEgg.visible = p < .38;
        if (p < .17) approachEgg('right', 1, anchors.egg, range(p, 0, .17));
        else if (p < .38) setHand('right', wristAt(1, wholeEgg.position), 'pinch', handQ(1));
        if (p >= .25 && p < .38) approachEgg('left', -1, wholeEgg.position, range(p, .25, .38));
        if (p >= .38) {
          const spread = smooth(range(p, .41, .68));
          const center = moveArc(tap, open, range(p, .38, .54), .020).add(V(0, .012 * smooth(range(p, .54, .68)), 0));
          shells.forEach((shell, i) => {
            const side = i ? 1 : -1, which = i ? 'right' : 'left';
            const held = center.clone().add(V(side * spread * .046, 0, 0));
            const dump = anchors.shells.clone().add(V(side * .023, .009, 0));
            shell.visible = true; shell.position.copy(moveArc(held, dump, range(p, .68, .86), .055));
            shell.quaternion.copy(qEuler(0, 0, side * spread * .60));
            const wrist = wristAt(side, shell.position, shell.quaternion), q = handQ(side, shell.quaternion);
            if (p < .86) setHand(which, wrist, 'pinch', q);
            else withdraw(which, wrist, range(p, .86, 1), 'pinch', q);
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
      } else if (f.eggLocation !== 'none') { wholeEgg.visible = false; shells.forEach((o, i) => { o.visible = true; o.position.copy(anchors.shells).add(V((i ? 1 : -1) * .023, .009, 0)); o.quaternion.copy(qEuler(0, 0, (i ? 1 : -1) * .6)); }); }
    } else if (index > 0 && s.orders[0].finalFood?.eggLocation !== 'none') { wholeEgg.visible = false; shells.forEach((o, i) => { o.visible = true; o.position.copy(anchors.shells).add(V((i ? 1 : -1) * .023, .009, 0)); o.quaternion.copy(qEuler(0, 0, (i ? 1 : -1) * .6)); }); }
    if (active && id === 'assemble_cheese') {
      const target = platedBread, leftOffset = V(-.052, .037, .055), rightOffset = V(.048, .032, .050);
      const leftQ = qEuler(.10, Math.PI - .40), rightQ = qEuler(.10, Math.PI + .40);
      const lowerT = range(p, .14, .36); bread.position.copy(moveArc(breadHomes[1], target, lowerT, .12));
      if (p < .14) { const rest = restTargets(options).left; setHand('left', moveArc(rest.p, breadHomes[1].clone().add(leftOffset), range(p, 0, .14), .06), 'pinch', rest.q.clone().slerp(leftQ, smooth(range(p, 0, .14))), smooth(range(p, 0, .14))); }
      else if (p < .36) setHand('left', bread.position.clone().add(leftOffset), 'pinch', leftQ);
      const cheeseT = range(p, .40, .60); cheese.position.copy(moveArc(anchors.cheese, target.clone().add(V(0, .02525, 0)), cheeseT, .07));
      if (p >= .24 && p < .40) { const rest = restTargets(options).right; setHand('right', moveArc(rest.p, anchors.cheese.clone().add(rightOffset), range(p, .24, .40), .045), 'pinch', rest.q.clone().slerp(rightQ, smooth(range(p, .24, .40)))); }
      else if (p >= .40 && p < .60) setHand('right', cheese.position.clone().add(rightOffset), 'pinch', rightQ);
      else if (p >= .60) withdraw('right', target.clone().add(V(0, .02525, 0)).add(rightOffset), range(p, .60, .82), 'rest', rightQ);
      const topT = range(p, .66, .90); breads[2].position.copy(moveArc(breadHomes[2], target.clone().add(V(0, .0285, 0)), topT, .12));
      if (p >= .36 && p < .66) setHand('left', moveArc(target.clone().add(leftOffset), breadHomes[2].clone().add(leftOffset), range(p, .36, .66), .09), 'pinch', leftQ, 1 - .7 * Math.sin(range(p, .36, .66) * Math.PI));
      else if (p >= .66 && p < .92) setHand('left', breads[2].position.clone().add(leftOffset), 'pinch', leftQ);
      else if (p >= .92) withdraw('left', target.clone().add(V(0, .0285, 0)).add(leftOffset), range(p, .92, 1), 'rest', leftQ);
    }
    if (active && id === 'toast_down') {
      const source = menu === 'cheese' ? platedBread : breadSource;
      if (p < .16) reach('right', source.clone().add(V(.04, .015, 0)), p / .16, 'pinch');
      const t = range(p, .16, .60); bread.position.copy(moveArc(source, anchors.grill, t, .10));
      if (p >= .16 && p < .66) setHand('right', bread.position.clone().add(V(.052, .04, .055)), 'pinch', qEuler(.1, Math.PI + .45));
      else if (p >= .66) withdraw('right', anchors.grill.clone().add(V(.052, .04, .055)), range(p, .66, 1));
    }
    if (active && ['flip_toast', 'toast_plate'].includes(id)) {
      const home = homes.tongs, homeGrip = tongs.userData.grip.clone().applyQuaternion(home.q).add(home.p);
      const liftAt = id === 'flip_toast' ? .20 : .34, landAt = id === 'flip_toast' ? .57 : .78;
      if (p < .14) reach('right', homeGrip, p / .14, 'grip', home.q.clone().multiply(qEuler(0, Math.PI)));
      const toolTravel = p < liftAt ? range(p, .14, liftAt) : p < landAt + .015 ? 1 : 1 - range(p, landAt + .015, .93);
      let breadPoint = anchors.grill.clone(), rotation = f.toastSide === 1 ? Math.PI : 0;
      if (id === 'flip_toast') { const t = range(p, liftAt, landAt); rotation = smooth(t) * Math.PI; breadPoint.y += Math.sin(t * Math.PI) * .11 + breadHeight * .5 * (1 - Math.cos(rotation)); bread.position.copy(breadPoint); bread.quaternion.copy(qEuler(0, 0, rotation)); }
      else { breadPoint.copy(moveArc(anchors.grill.clone().add(V(0, breadHeight, 0)), platedBread.clone().add(V(0, breadHeight, 0)), range(p, liftAt, landAt), .13)); bread.position.copy(breadPoint); }
      const jaw = breadPoint.clone().add(V(0, .010, 0)), q = qEuler(0, 0, id === 'flip_toast' ? rotation : 0);
      const targetGrip = tongs.userData.grip.clone().applyQuaternion(q).add(jaw); toolPose('tongs', targetGrip, q, toolTravel); tongs.userData.setOpen(p >= liftAt && p <= landAt ? .28 : .80);
      if (p >= .14 && p < .93) { gripHand('right', tongs); stateInfo.activeTool = 'tongs'; }
      if (p >= .93) { const homeQ = home.q.clone().multiply(qEuler(0, Math.PI)); withdraw('right', homeGrip.clone().sub(V(0, -.014, .071).applyQuaternion(homeQ)), range(p, .93, 1), 'rest', homeQ); }
    }
    if (menu === 'cheese' && f.cheeseAssembled && id !== 'assemble_cheese') {
      const q = bread.quaternion, thickness = V(0, upperBreadOffset, 0).applyQuaternion(q); breads[2].position.copy(bread.position).add(thickness); breads[2].quaternion.copy(q); cheese.position.copy(bread.position).add(V(0, cheeseOffset, 0).applyQuaternion(q)); cheese.quaternion.copy(q); cheese.scale.set(1 + clamp(f.cheeseMelt) * .04, 1 - clamp(f.cheeseMelt) * .28, 1 + clamp(f.cheeseMelt) * .04);
    }
    if (active && ['grip_turner', 'grip_retry', 'transfer_egg'].includes(id)) {
      const panGrip = pan.userData.handleGrip.clone().add(anchors.pan), approach = anchors.pan.clone().add(V(0, .053, .158));
      reach('left', panGrip, id === 'grip_turner' ? range(p, .08, .52) : id === 'transfer_egg' && p > .89 ? 1 - range(p, .89, 1) : 1, 'grip', qEuler(.08, Math.PI - .70));
      if (id === 'grip_turner' || id === 'grip_retry') {
        const grip = turner.userData.grip.clone().add(approach); const travel = id === 'grip_turner' ? range(p, .23, .80) : 1;
        if (id === 'grip_turner' && p < .23) { const homeGrip = turner.userData.grip.clone().applyQuaternion(homes.turner.q).add(homes.turner.p); reach('right', homeGrip, p / .23, 'grip', homes.turner.q.clone().multiply(qEuler(0, Math.PI))); }
        else { toolPose('turner', grip, qEuler(), travel); gripHand('right', turner); }
        if (id === 'grip_retry') { turner.rotation.z = Math.sin(p * Math.PI) * .08; }
      } else {
        const support = 46 / 132, lift = 52 / 132, place = 103 / 132, withdrawAt = 118 / 132;
        const panSupport = anchors.pan.clone().add(V(0, -.0027, 0)), landing = platedBread.clone().add(V(0, .0228, 0));
        if (p <= support) turner.position.copy(moveArc(approach, panSupport, p / support, .022));
        else if (p <= lift) turner.position.copy(panSupport);
        else if (p <= place) turner.position.copy(moveArc(panSupport, landing, range(p, lift, place), .13));
        else if (p <= withdrawAt) turner.position.copy(landing).add(V(0, -.0004 * range(p, place, withdrawAt), smooth(range(p, place, withdrawAt)) * .155));
        else { turner.position.copy(moveArc(landing.clone().add(V(0, -.0004, .155)), homes.turner.p, range(p, withdrawAt, .96), .07)); turner.quaternion.copy(qEuler().slerp(homes.turner.q, smooth(range(p, withdrawAt, .96)))); }
        if (p <= withdrawAt) turner.quaternion.identity(); turner.userData.owner = p < .96 ? 'chef' : 'counter'; stateInfo.activeTool = p < .96 ? 'turner' : null; if (p < .96) gripHand('right', turner); else { const q = homes.turner.q.clone().multiply(qEuler(0, Math.PI)), grip = turner.userData.grip.clone().applyQuaternion(homes.turner.q).add(homes.turner.p); withdraw('right', grip.sub(V(0, -.014, .071).applyQuaternion(q)), range(p, .96, 1), 'rest', q); }
        if (p >= support && p < lift) { egg.position.copy(anchors.pan).add(V(0, -.0045 + .0024 * smooth(range(p, support, lift)), 0)); }
        else if (p >= lift && p < place) { egg.position.copy(turner.position).add(V(0, .0006, 0)); egg.visible = true; stateInfo.eggOwner = 'turner'; }
        else if (p >= place) { egg.position.copy(platedBread).add(V(0, .0234 - .0024 * smooth(range(p, place, withdrawAt)), 0)); stateInfo.eggOwner = 'toast'; }
      }
    }
    if (active && menu === 'tomato') {
      const cutCenter = anchors.board.clone().add(V(.13, .032, 0));
      tomato.visible = f.tomatoCuts < 6;
      if (id === 'slice_tomato') {
        if (p < .18) reach('left', anchors.tomato.clone().add(V(-.022, .006, .01)), range(p, 0, .18), 'pinch', qEuler(.10, Math.PI - .4));
        tomato.position.copy(moveArc(anchors.tomato, cutCenter, range(p, .18, .30), .065));
        if (p >= .18 && p < .30) setHand('left', tomato.position.clone().add(V(-.04, .01, .055)), 'pinch', qEuler(.1, Math.PI - .4));
        else if (p >= .30 && p <= .90) setHand('left', cutCenter.clone().add(V(-.055 - f.tomatoCuts * .004, .025, .055)), 'pinch', qEuler(.18, Math.PI - .4));
        const homeGrip = knife.userData.grip.clone().applyQuaternion(homes.knife.q).add(homes.knife.p);
        const stroke = p < .36 ? .07 : p <= .86 ? Math.abs(Math.sin((p - .36) / .10 * Math.PI)) * .068 : .07 * smooth(range(p, .86, .92));
        const knifePoint = anchors.board.clone().add(V(.16 - f.tomatoCuts * .009, stroke, 0));
        if (p < .16) reach('right', homeGrip, p / .16, 'grip', homes.knife.q.clone().multiply(qEuler(0, Math.PI)));
        else if (p < .95) { const travel = p < .32 ? range(p, .16, .32) : p < .88 ? 1 : 1 - range(p, .88, .95); const grip = knife.userData.grip.clone().add(knifePoint); toolPose('knife', grip, qEuler(), travel); gripHand('right', knife); stateInfo.activeTool = 'knife'; }
        else { const q = homes.knife.q.clone().multiply(qEuler(0, Math.PI)); withdraw('right', homeGrip.clone().sub(V(0, -.014, .071).applyQuaternion(q)), range(p, .95, 1), 'rest', q); }
        if (p > .90) withdraw('left', cutCenter.clone().add(V(-.055 - f.tomatoCuts * .004, .025, .055)), range(p, .90, 1), 'rest', qEuler(.18, Math.PI - .4));
      } else if (f.tomatoCuts > 0) tomato.position.copy(cutCenter);
      if (f.tomatoCuts > 0) { tomato.scale.set((1 - f.tomatoCuts / 6) * 1.08, .91, 1); tomato.position.x -= f.tomatoCuts * .005; }
      slices.forEach((slice, i) => {
        slice.visible = i < f.tomatoCuts;
        const source = anchors.board.clone().add(V(.17 - i * .010, .030, 0));
        const target = platedBread.clone().add(V((i % 2 - .5) * .040, .0225 + Math.floor(i / 2) * .001, (Math.floor(i / 2) - 1) * .032));
        const start = .07 + i * .135, end = start + .115, moving = id === 'assemble_tomato'; const t = moving ? range(p, start, end) : f.tomatoPlated ? 1 : 0;
        slice.position.copy(moveArc(source, target, t, .09)); slice.quaternion.copy(qEuler(0, 0, Math.PI / 2).slerp(qEuler(), smooth(t)));
        if (moving) {
          const side = i % 2 ? -1 : 1, which = side < 0 ? 'left' : 'right', q = qEuler(.12, Math.PI + side * .32), offset = V(side * .025, .034, .050), begin = i > 1 ? start - .155 : Math.max(0, start - .115);
          const previous = i > 1 ? platedBread.clone().add(V(((i - 2) % 2 - .5) * .040, .0225 + Math.floor((i - 2) / 2) * .001, (Math.floor((i - 2) / 2) - 1) * .032)).add(offset) : restTargets(options)[which].p;
          if (p >= begin && p < start) setHand(which, moveArc(previous, source.clone().add(offset), range(p, begin, start), .04), 'pinch', q, smooth(range(p, begin, start)));
          else if (p >= start && p <= end) setHand(which, slice.position.clone().add(offset), 'pinch', q);
          else if (i >= 4 && p > end) withdraw(which, target.clone().add(offset), range(p, end, 1), 'rest', q);
        }
      });
    }
    if (active && id === 'cut_cheese') {
      const homeGrip = knife.userData.grip.clone().applyQuaternion(homes.knife.q).add(homes.knife.p);
      const stroke = .065 * (1 - smooth(range(p, .25, .45)));
      const knifePoint = platedBread.clone().add(V(0, .001 + stroke, 0));
      if (p < .13) reach('right', homeGrip, p / .13, 'grip', homes.knife.q.clone().multiply(qEuler(0, Math.PI)));
      else if (p < .65) { toolPose('knife', knife.userData.grip.clone().add(knifePoint), qEuler(), p < .25 ? range(p, .13, .25) : p < .50 ? 1 : 1 - range(p, .50, .65)); gripHand('right', knife); stateInfo.activeTool = 'knife'; }
      if (p < .48) reach('left', platedBread.clone().add(V(-.060, .052, .010)), range(p, .05, .22), 'support', qEuler(.1, Math.PI - .3));
      else if (p < .65) { const q = qEuler(.1, Math.PI - .3), from = platedBread.clone().add(V(-.060, .052, .010)).sub(V(0, -.014, .071).applyQuaternion(q)); setHand('left', moveArc(from, platedBread.clone().add(V(-.115, .030, .010)), range(p, .48, .65), .025), 'pinch', q.clone().slerp(qEuler(0, Math.PI / 2), smooth(range(p, .48, .65)))); }
    }
    if (menu === 'cheese' && f.cheeseCut) {
      bread.visible = false; breads[2].visible = false; cheese.visible = false;
      const spread = id === 'cut_cheese' ? .032 * smooth(range(p, .73, .87)) : .032;
      cutHalves.forEach((half, i) => { const side = i ? 1 : -1; half.visible = true; half.position.copy(platedBread).add(V(side * spread / 2, 0, 0)); half.children[1].position.y = cheeseOffset; half.children[1].scale.y = cheeseThickness / .0055; half.children[2].position.y = upperBreadOffset; });
      if (id === 'cut_cheese' && p >= .65) {
        for (const [which, side] of [['left', -1], ['right', 1]]) {
          const q = qEuler(0, -side * Math.PI / 2), target = platedBread.clone().add(V(side * (.115 + spread / 2), .030, .010));
          if (side > 0 && p < .73) { const homeQ = homes.knife.q.clone().multiply(qEuler(0, Math.PI)), from = knife.userData.grip.clone().applyQuaternion(homes.knife.q).add(homes.knife.p).sub(V(0, -.014, .071).applyQuaternion(homeQ)); setHand(which, moveArc(from, target, range(p, .65, .73), .04), 'pinch', homeQ.clone().slerp(q, smooth(range(p, .65, .73)))); }
          else if (p < .93) setHand(which, target, 'pinch', q);
          else withdraw(which, target, range(p, .93, 1), 'rest', q);
        }
        cheeseStrings.forEach((o, i) => { const a = platedBread.clone().add(V(-spread / 2, .024, (i - 1) * .025)), b = a.clone().add(V(spread, 0, 0)); o.visible = p < .87; o.position.copy(a).lerp(b, .5); o.quaternion.setFromUnitVectors(Y, V(1, 0, 0)); o.scale.set(1 - smooth(range(p, .82, .87)) * .7, Math.max(.001, spread), 1 - smooth(range(p, .82, .87)) * .7); });
      }
    }
    if (active && id === 'garnish') {
      const handQ = qEuler(0, Math.PI), offset = V(0, -.014, .071).applyQuaternion(handQ);
      const saltSource = salt.userData.grip.clone().add(homes.salt.p), pepperSource = pepper.userData.grip.clone().add(homes.pepper.p);
      const saltGrip = platedBread.clone().add(V(-.027, .17, .005)), pepperGrip = platedBread.clone().add(V(.024, .17, -.003));
      const capPoint = pepperGrip.clone().add(V(0, .063, 0)), capQ = qEuler(.2, Math.PI - .4), capWrist = capPoint.clone().sub(V(0, -.014, .071).applyQuaternion(capQ));
      // Each source-to-source handoff is a continuous reach; the condiment is
      // released at its own home before the hand travels to the next object.
      if (p < .12) reach('right', saltSource, range(p, 0, .12));
      else if (p < .37) {
        const t = p < .23 ? range(p, .12, .23) : p < .30 ? 1 : 1 - range(p, .30, .37);
        toolPose('salt', saltGrip, qEuler(.12, 0, Math.PI - .25 + Math.sin(s.time * 15) * .07), t); gripHand('right', salt); stateInfo.activeTool = 'salt';
      } else if (p < .40) setHand('right', moveArc(saltSource.clone().sub(offset), pepperSource.clone().sub(offset), range(p, .37, .40), .025), 'grip', handQ, smooth(range(p, .37, .40)));
      else if (p < .58) {
        const t = p < .46 ? range(p, .40, .46) : p < .50 ? 1 : 1 - range(p, .50, .58);
        toolPose('pepper', pepperGrip, qEuler(), t); gripHand('right', pepper); stateInfo.activeTool = 'pepper';
        if (p >= .46 && p <= .50) pepper.userData.cap.rotation.y = Math.sin(s.time * 10) * .8;
      } else if (menu !== 'tomato') withdraw('right', pepperSource.clone().sub(offset), range(p, .58, .84));
      if (p >= .36 && p < .46) reach('left', capPoint, range(p, .36, .46), 'grip', capQ);
      else if (p >= .46 && p < .50) setHand('left', capWrist, 'grip', capQ);
      else if (p >= .50 && menu !== 'tomato') withdraw('left', capWrist, range(p, .50, .79), 'rest', capQ);
      grains.visible = p >= .235 && p <= .31 || p >= .46 && p <= .515;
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
    basil.forEach((leaf, i) => {
      if (menu !== 'tomato' || !active) return;
      const target = platedBread.clone().add(V((i - 1) * .025, .031 + i * .0008, Math.sin(i * 2.4) * .018));
      if (id === 'garnish') {
        const land = [.67, .75, .83][i], take = [.58, .65, .74][i], begin = [.50, .58, .67][i], which = i === 1 ? 'right' : 'left', side = i === 1 ? 1 : -1;
        const q = qEuler(.1, Math.PI + side * .28), gripOffset = V(side * .021, .032, .048), t = range(p, take, land);
        leaf.position.copy(moveArc(basilHomes[i], target, t, .085)); leaf.quaternion.copy(qEuler(.1, i * 1.7, .12).slerp(qEuler(0, i * 1.8, 0), smooth(t)));
        let start;
        if (i === 0) { const capQ = qEuler(.2, Math.PI - .4); start = platedBread.clone().add(V(.024, .233, -.003)).sub(V(0, -.014, .071).applyQuaternion(capQ)); }
        else if (i === 1) start = pepper.userData.grip.clone().add(homes.pepper.p).sub(V(0, -.014, .071).applyQuaternion(qEuler(0, Math.PI)));
        else start = platedBread.clone().add(V(-.025, .031, 0)).add(gripOffset);
        if (p >= begin && p < take) setHand(which, moveArc(start, basilHomes[i].clone().add(gripOffset), range(p, begin, take), .045), 'pinch', q, smooth(range(p, begin, take)));
        else if (p >= take && p < land + .005) setHand(which, leaf.position.clone().add(gripOffset), 'pinch', q);
        else if (i > 0 && p >= land + .005) withdraw(which, target.clone().add(gripOffset), range(p, land + .005, .995), 'rest', q);
      } else if (f.basilLeaves > i) { leaf.position.copy(target); leaf.quaternion.copy(qEuler(0, i * 1.8, 0)); }
    });
    if (active && (id === 'lift_plate' || id === 'serve_plate')) {
      for (const [which, side] of [['left', -1], ['right', 1]]) {
        const wrist = currentPlate.clone().add(V(side * .153, -.018, .018)); const q = qEuler(0, -side * Math.PI / 2, Math.PI);
        if (id === 'lift_plate' && p < .40) { const rest = restTargets(options)[which]; setHand(which, moveArc(rest.p, wrist, range(p, 0, .40), .055), 'support', rest.q.clone().slerp(q, smooth(range(p, 0, .40)))); }
        else if (id === 'serve_plate' && p > .86) withdraw(which, wrist, range(p, .86, 1), 'support', q);
        else setHand(which, wrist, 'support', q);
      }
    }
    if (active && options.ticketHeld && options.ticketPosition && ['accept_order', 'clip_ticket', 'read_recipe'].includes(id)) {
      const ticketPoint = point(options.ticketPosition).add(V(.060, -.055, .022)); setHand('right', ticketPoint.clone().add(V(.015, -.004, .052)), 'pinch', qEuler(.1, Math.PI + .30));
    }
    if (options.serverCarrying) { targets.left = restTargets(options).left; targets.right = restTargets(options).right; }
    if (expired) {
      // Guests may need another 9–13 seconds to leave the room. Physical
      // cleanup still takes 2.2 seconds and remains finished in later phases.
      const cleanupProgress = id === 'cleanup' ? clamp(s.phase.elapsed / 2.2) : 1;
      const dump = V(1.88, .96, .20), t = range(cleanupProgress, .1, .65), discarded = cleanupProgress >= .72;
      plates[index].position.copy(moveArc(currentPlate, dump, t, .08)); plates[index].visible = !discarded;
      const delta = plates[index].position.clone().sub(currentPlate); if (f.toastLocation !== 'board') bread.position.add(delta); if (menu === 'egg' && f.eggLocation === 'toast') egg.position.add(delta);
      if (menu === 'cheese' && f.cheeseAssembled) { cheese.position.add(delta); breads[2].position.add(delta); cutHalves.forEach(o => o.position.add(delta)); }
      if (menu === 'tomato') { if (f.tomatoPlated) slices.forEach(o => o.position.add(delta)); basil.forEach((o, i) => { if (i < f.basilLeaves) o.position.add(delta); }); }
      if (discarded) {
        bread.visible = false; oilFilm.visible = false; if (f.butter > 0 || f.butterFilm > 0) currentButter.visible = false;
        if (menu === 'egg') egg.visible = false;
        if (menu === 'cheese') { cheese.visible = false; breads[2].visible = false; cutHalves.forEach(o => o.visible = false); }
        if (menu === 'tomato') { if (f.tomatoTaken) tomato.visible = false; slices.forEach(o => o.visible = false); basil.forEach((o, i) => { if (i < f.basilLeaves) o.visible = false; }); }
      }
    }
    // Preserve the cut sandwich after the subsequent tomato order begins.
    if (index > 1 && s.orders[1]?.handoffAt != null && s.orders[1]?.finalFood?.cheeseCut) {
      const dish = outgoingPlatePosition(1), thickness = .0055 * (1 - clamp(s.orders[1].finalFood.cheeseMelt || 0) * .28);
      breads[1].visible = breads[2].visible = cheese.visible = false;
      cutHalves.forEach((half, i) => { half.visible = true; half.position.copy(dish).add(V((i ? 1 : -1) * .016, .0045, 0)); half.children[1].position.y = .0225 + thickness / 2; half.children[1].scale.y = thickness / .0055; half.children[2].position.y = .023 + thickness; });
    }
    cutMaterialLinks.forEach(([source, target]) => { target.color.copy(source.color); });
    left.group.visible = active && targets.left.active && targets.left.p.distanceTo(restTargets(options).left.p) > .009; right.group.visible = active && targets.right.active && targets.right.p.distanceTo(restTargets(options).right.p) > .009;
    left.place(targets.left.p, targets.left.q, targets.left.pose, targets.left.curl, options); right.place(targets.right.p, targets.right.q, targets.right.pose, targets.right.curl, options);
    Object.assign(frameOwner, { index, breadIndex, id, p, f, orders: s.orders });
    group.updateMatrixWorld(true);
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
      item('egg-contents', egg, stateInfo.eggOwner),
      item('cheese', cheese, cheese.position.distanceTo(anchors.cheese) < .01 ? 'cheese-dish' : 'sandwich'),
      item('tomato', tomato, tomato.position.distanceTo(anchors.tomato) < .01 ? 'tomato-bowl' : id === 'slice_tomato' && p < .30 ? 'chef' : 'board'),
      ...basil.map((object, i) => item('basil-' + i, object, object.position.distanceTo(basilHomes[i]) < .01 ? 'basil-plant' : f.basilLeaves > i ? 'plate' : 'chef')),
    ];
    let meshes = 0, triangles = 0, skinnedMeshes = 0; group.traverse(o => { if (o.isMesh) { meshes++; if (o.isSkinnedMesh) skinnedMeshes++; triangles += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3 * (o.isInstancedMesh ? o.count : 1); } });
    return { meshes, triangles, skinnedMeshes, ...JSON.parse(JSON.stringify(stateInfo)), anchors: Object.fromEntries(Object.entries(anchors).map(([key, value]) => [key, value.toArray()])) };
  }
  function dispose() { const geometries = new Set(), materials = new Set(), textures = new Set(); group.traverse(o => { if (!o.isMesh) return; geometries.add(o.geometry); for (const m of Array.isArray(o.material) ? o.material : [o.material]) { materials.add(m); if (m.map) textures.add(m.map); } }); geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()); textures.forEach(t => t.dispose()); }
  return { group, staticGroup, movableGroup, anchors, update, diagnostics, dispose, objects: { pan, plates, breads, egg, wholeEgg, shells, butter, cheese, tomato, slices, basil, ...tools, leftHand: left.hand, rightHand: right.hand } };
}

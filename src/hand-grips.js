import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const Y = V(0, 1, 0);
const qEuler = (x = 0, y = 0, z = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z));

// A neutral right-hand wrap keeps the thumb toward an upright container's neck.
// The previous -Y thumb frame made every bottle pickup an inverted grip.
export const UPRIGHT_GRIP_Q = qEuler(0, Math.PI, Math.PI / 2);
// Oblique power grasp: metacarpals follow the incoming forearm and thumb side
// points toward the working end. A straight-down finger frame forced a
// raised elbow and a sharply bent wrist even when its contact fit was exact.
export const TOOL_GRIP_Q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(1, 0, 0), V(0, -1, 0))).multiply(qEuler(0, .95, 0));
// Thumb coordinates: CMC abduction, sweep, opposition, MCP flexion, IP flexion.
// The last two are positive palmar hinges; no profile rolls a thumb through
// 180 degrees or bends its distal joint backwards to fabricate contact.
export const GRIP_FITS = {
  oil: {
    thumb: [0.35, 0.7, 0.15, 0.2, 0.11875],
    fingers: [
      [0.3082, 0.437, 0.437],
      [0.3484, 0.494, 0.494],
      [0.3283, 0.4655, 0.4655],
      [0.2814, 0.399, 0.399],
    ],
    anchor: [0, -0.064, 0.082],
  },
  salt: {
    thumb: [0.053125, 0.65, 0.15, 0.4, 0.2],
    fingers: [
      [0.3752, 0.532, 0.532],
      [0.4355, 0.6175, 0.6175],
      [0.402, 0.57, 0.57],
      [0.31434725, 0.44571625, 0.44571625],
    ],
    anchor: [0, -0.048, 0.078],
  },
  pepper: {
    thumb: [0, 0.7, 0.1375, 0.2, 0.00625],
    fingers: [
      [0.4368065, 0.6193525, 0.6193525],
      [0.5545925, 0.7863625, 0.7863625],
      [0.49621875, 0.70359375, 0.70359375],
      [0.28955725, 0.41056625, 0.41056625],
    ],
    anchor: [0, -0.039, 0.078],
  },
  turner: {
    thumb: [0.25, 0.33, -0.06625, 0.735, 0.22171875],
    fingers: [[0.368395313, 0.522351562, 0.384890625], [0.39906875, 0.56584375, 0.4169375], [0.63356875, 0.89834375, 0.6619375], [0.833521875, 1.181859375, 0.87084375]],
    anchor: [-0.0084, -0.045167188, 0.0679875],
  },
  knife: {
    thumb: [0.270625, 0.33, -0.2828125, 0.515, 0.2034375],
    fingers: [[0.387971875, 0.550109375, 0.40534375], [0.361067188, 0.511960938, 0.377234375], [0.588657813, 0.834664062, 0.615015625], [0.7529125, 1.0675625, 0.786625]],
    anchor: [-0.0084, -0.041403125, 0.0684],
  },
  tongs: {
    // Keep the index/middle clear of the flared arms while the thumb comes
    // around from above. This is an unloaded pre-grasp, before spring contact.
    approachAt: .62,
    approachThumb: [0.058125, -0.018125, -0.004375, 0.388125, 0.12375],
    approachFingers: [[.21375,.44125,.2956375],[.05,.355,.23785],[.18,.22,.15],[.22,.25,.17]],
    // Separate pad fits follow the real steel arms as the spring opens.
    squeezeStart: .87,
    openThumb: [0.09, -0.13, 0.1475, 0.5, 0.115],
    openFingers: [[0.21375, 0.44125, 0.2956375], [0.05, 0.355, 0.23785], [0.9825, 0.91375, 0.6122125], [1.30625, 1.09625, 0.7344875]],
    thumb: [0.09, -0.11, 0.17, 0.51, 0.12],
    fingers: [[0.33375, 0.69625, 0.4664875], [0.16, 0.755, 0.50585], [0.93, 0.98375, 0.6591125], [1.34375, 1.08625, 0.7277875]],
    anchor: [0, -0.0498, 0.0702],
  },
  egg: {
    fingers: [[.25, .5984375, .4703125], [.25, .584375, .3796875], [.25, .4, .4625], [.04, .6, .6203125]],
    spread: [-.3542915, -.403021, -.030037, -.01968],
    thumb: [.20625, -.09375, .465625, .2625, 0],
    anchor: [-.010, -.045, .097],
  },
  tomato: {
    spread: [-0.4, -0.12, 0.06, 0.3],
    thumb: [0.42, 0.55, 0.1, 0.5, 0.25],
    fingers: [
      [0.3552005, 0.5036425, 0.5036425],
      [0.36582, 0.5187, 0.5187],
      [0.3283, 0.4655, 0.4655],
      [0.2814, 0.399, 0.399],
    ],
    anchor: [0, -0.058, 0.082],
    pinchGap: null,
  },
  slice: {
    fingers: [
      [0.845905512, 1.27984252, 0.914112339],
      [1.4, 1.5, 0.9],
      [1.4, 1.5, 0.9],
      [1.4, 1.5, 0.9],
    ],
    pinchGap: 0.0076,
  },
  plate: {
    fingers: [
      [0.822165, 1.540276, 0.606883],
      [0.25, 1.2, 1.1],
      [0.3, 1.3, 1.15],
      [0.35, 1.25, 1.1],
    ],
    spread: [0.455, 0.025, -0.025, -0.06],
    pinchGap: 0.003,
  },
  pan_handle: {
    pinchGap: null,
    thumb: [0.46, 0.55, 0.313125, 0.37, 0.20125],
    fingers: [
      [0.6557625, 0.9298125, 0.9298125],
      [0.7411875, 1.0509375, 1.0509375],
      [0.702453125, 0.996015625, 0.996015625],
      [0.63315, 0.89775, 0.89775],
    ],
    anchor: [0, -0.0385, 0.068],
  },
  knob: {
    fingers: [
      [0.56, 1.30875, 1.272842654],
      [0.65, 1.05, 0.75],
      [0.75, 1.12, 0.78],
      [0.85, 1.2, 0.8],
    ],
    spread: [0.38, 0.025, -0.025, -0.06],
    thumb: [0.24875, 0.84875, 0.1878125, 0.35, 0.25625],
    pinchGap: null,
    anchor: [0.0397188202, -0.0174010912, 0.0744554471],
  },
  paper: {
    abduction: [-0.7, 0, 0, 0],
  },
  butter: {
    fingers: [
      [0.7, 0.7, 0.4],
      [1.4, 1.5, 0.9],
      [1.4, 1.5, 0.9],
      [1.4, 1.5, 0.9],
    ],
    spread: [0.22, 0.025, -0.025, -0.06],
    thumb: [0.08, 0.55, 0.25125, 0.34875, 0.19875],
    anchor: [0.03809774, -0.0506278, 0.073774957],
    pinchGap: null,
  },
  bread: {
    fingers: [
      [0.55, 0.9, 0.4],
      [1.4, 1.5, 0.9],
      [1.4, 1.5, 0.9],
      [1.4, 1.5, 0.9],
    ],
    spread: [0.22, 0.025, -0.025, -0.06],
    abduction: [-0.7, 0, 0, 0],
    thumb: [-0.0390625, 0.75, 0.0390625, 0.2875, 0.1],
    pinchGap: null,
    anchor: [0.027829718, -0.049226034, 0.076783615],
  },
  cheese: {
    fingers: [
      [0.845905512, 1.27984252, 0.914112339],
      [1.4, 1.5, 0.9],
      [1.4, 1.5, 0.9],
      [1.4, 1.5, 0.9],
    ],
    pinchGap: 0.006,
  },
  pepper_cap: {
    fingers: [
      [0.8, 0.5, 0.35],
      [1.2, 1.4, 0.9],
      [1.25, 1.45, 0.95],
      [1.3, 1.45, 0.95],
    ],
    spread: [0.16, 0.025, -0.025, -0.06],
    abduction: [0, 0, 0, 0],
    thumb: [0.394375, 0.55, 0.25125, 0.35125, 0.20125],
    pinchGap: null,
    anchor: [0.035726126, -0.055072096, 0.059878118],
  },
};
export const KNOB_GRIP_Q = new THREE.Quaternion(-0.44219800388572295, -0.39116094591991096, 0.620616353033084, -0.5160323459769136);
export const KNOB_CONTACT = V(0, .00025, .01425);
// Approach from the chef-facing edge. The metacarpals follow the incoming
// forearm instead of pointing sideways across the counter during the carry.
export const BUTTER_GRIP_Q = qEuler(0, Math.PI / 2).multiply(new THREE.Quaternion(-.5002939211858749, .5918078333755469, -.3535143202351394, .5239247142180733));
export const BUTTER_CONTACT = V(.008, .0065, .0005);
export const BREAD_GRIP_Q = new THREE.Quaternion(-0.444740497003,0.893289313454,-0.061191386865,0.022264477722);
export const BREAD_ASSEMBLY_Q = new THREE.Quaternion(-0.444740497003,0.893289313454,-0.061191386865,0.022264477722);
export const PEPPER_CAP_Q = new THREE.Quaternion(-.07567278173688519, .7203140426759816, .07828436658911858, .685049536877244);
export const PEPPER_CAP_CONTACT = V(-.002, .013, -.005);
export const plateHandQ = side => qEuler(0, side * .28).multiply(qEuler(0, 0, side * .2264)).multiply(qEuler(0, side * 2.861925)).multiply(qEuler(.229925));
export const plateContact = side => V(side * .1324825, .014, 0).applyAxisAngle(Y, side * .28);

/**
 * Morning Counter's deterministic, DOM-free simulation.
 * Seconds here are simulation seconds. A creator may scale update(dt); contacts,
 * timers, scoring and the recording's final hold all use this same clock.
 */

export const MENU = Object.freeze({
  egg: Object.freeze({
    id: 'egg', name: 'ขนมปังไข่ดาว', english: 'SUNNY-SIDE TOAST', timeLimit: 195,
    ingredients: ['ขนมปังซาวร์โด 1 แผ่น', 'ไข่ไก่ 1 ฟอง', 'เนย 1 ก้อน', 'เกลือ · พริกไทย'],
    steps: ['อุ่นกระทะและละลายเนย', 'ทอดไข่ไฟกลาง พร้อมปิ้งขนมปังสองด้าน', 'ย้ายไข่ลงขนมปัง ปรุงรส แล้วส่งจาน'],
  }),
  cheese: Object.freeze({
    id: 'cheese', name: 'แซนด์วิชชีสย่าง', english: 'GOLDEN GRILLED CHEESE', timeLimit: 180,
    ingredients: ['ขนมปังซาวร์โด 2 แผ่น', 'เชดดาร์ชีส 1 แผ่น', 'เนย 1 ก้อน', 'สมุนไพรเล็กน้อย'],
    steps: ['วางขนมปังแยกกันในช่องย่างทั้งสอง', 'กลับทีละแผ่น วางชีส และย่างอีกด้าน', 'ประกบหลังย่าง ตัดครึ่ง จัดจาน แล้วส่งให้ลูกค้า'],
  }),
  tomato: Object.freeze({
    id: 'tomato', name: 'โทสต์มะเขือเทศโหระพา', english: 'TOMATO & BASIL TOAST', timeLimit: 165,
    ingredients: ['ขนมปังซาวร์โด 1 แผ่น', 'มะเขือเทศ 6 แว่น', 'ใบโหระพา 3 ใบ', 'น้ำมันมะกอก · เกลือ'],
    steps: ['ปิ้งขนมปังทั้งสองด้าน', 'หั่นมะเขือเทศ 6 แว่นแล้วเรียงบนโทสต์', 'วางโหระพา 3 ใบ ปรุงรส แล้วส่งจาน'],
  }),
});

const EPS = 1e-9;
const CLAMP = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const CUSTOMER_NAMES = ['คุณนที', 'คุณมะลิ', 'คุณอรุณ'];
// Full standing/reverse-walk/exit bounds for the three physical guest routes.
// Failure recovery reserves the entrance until the outgoing guest is outside.
const CUSTOMER_EXIT_CLEARANCE = Object.freeze([9.9, 11.2, 13.7]);
const DEFAULTS = Object.freeze({
  seed: 29, day: 1, difficulty: 'standard', orderCount: 3, target: 240,
  deadlineScale: 1, heatMultiplier: 1, gripBlocked: false, pathBlocked: false,
  closingDuration: 3, serviceDurationScale: 1,
});

function hashSeed(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
function randomGenerator(seed) {
  let a = hashSeed(seed);
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function freshFood(menu) {
  return {
    heat: 0, heatTarget: 0, sizzle: 0, oilFilm: 0, butter: 0, butterFilm: 0,
    eggDoneness: 0, eggLocation: 'none', eggOnTurner: false,
    toastSides: [0, 0], toastSide: 0, toastLocation: 'board', toastOnHeat: false,
    // Each physical slice owns its heat history and location. Cheese uses both
    // grill slots; no cooked sandwich exists until the two slices are assembled.
    toasts: Array.from({ length: menu === 'cheese' ? 2 : 1 }, () => ({
      location: 'basket', side: 0, onHeat: false, sides: [0, 0], dose: [0, 0],
    })),
    cheeseMelt: 0, cheeseAdded: false, cheeseAssembled: false, cheeseCut: false,
    tomatoTaken: false, tomatoCuts: 0, tomatoPlated: false, basilPicked: false, basilLeaves: 0, salted: false, peppered: false, plated: false,
    plateLocation: 'board', seasoning: false, eggDose: 0, toastDose: [0, 0],
  };
}

// Keep the legacy aggregate fields available to timers, recipe diagnostics and
// old export consumers while rendering/scoring the actual individual slices.
function syncToastFood(food) {
  const slices = food.toasts;
  food.toastSides = [0, 1].map(side => slices.reduce((sum, slice) => sum + slice.sides[side], 0) / slices.length);
  food.toastDose = [0, 1].map(side => slices.reduce((sum, slice) => sum + slice.dose[side], 0) / slices.length);
  food.toastSide = Math.min(...slices.map(slice => slice.side));
  food.toastOnHeat = slices.some(slice => slice.onHeat);
  food.toastLocation = slices.some(slice => slice.location === 'grill') ? 'grill' : slices.some(slice => slice.location === 'hand') ? 'hand'
    : slices[0].location === 'plate' ? 'plate' : 'board';
}

function scoreQuality(order, food) {
  const quality = (value, ideal, tolerance) => CLAMP(1 - Math.abs(value - ideal) / tolerance);
  const toast = food.toasts.reduce((sum, slice) => sum + slice.sides.reduce((both, side) => both + quality(side, .8, .95), 0), 0) / (food.toasts.length * 2);
  let cooking = toast;
  if (order.menu === 'egg') cooking = toast * .35 + quality(food.eggDoneness, .86, .8) * .65;
  if (order.menu === 'cheese') cooking = toast * .6 + quality(food.cheeseMelt, .96, 1) * .4;
  if (order.menu === 'tomato') cooking = toast * .7 + (food.tomatoCuts === 6 ? 1 : 0) * .3;
  const plated = food.plated && food.seasoning;
  const plating = plated ? CLAMP(1 - order.placementError / .16) : 0;
  return { completion: 60, cooking: Math.round(25 * cooking), plating: Math.round(15 * plating) };
}

/** Each phase is a single bounded task. The chef advances without player input. */
const phase = (id, label, duration, events = []) => ({ id, label, duration, events });
const at = (fraction, type, detail) => ({ fraction, type, detail });

function orderPhases(order) {
  const pace = order.workingPace;
  const p = (id, label, duration, events = []) => phase(id, label, duration * pace, events);
  const list = [
    p('arrival', 'ลูกค้าคนถัดไปกำลังเข้ามา', [3.0, 3.6, 4.3][order.index] || 3.6),
    p('accept_order', 'รับใบออเดอร์จากลูกค้า', 2.2, [at(.55, 'order_accepted')]),
    p('read_recipe', 'ถือใบออเดอร์ อ่านสูตรก่อนหนีบ', 1.4, [at(.18, 'recipe_opened'), at(.90, 'recipe_closed')]),
    p('clip_ticket', 'หนีบใบออเดอร์ที่อ่านแล้วบนราว', 1.6, [at(.64, 'ticket_clipped')]),
    p('heat_pan', 'อุ่นกระทะด้วยไฟกลาง', 1.4, [at(.50, 'heat_started')]),
    p('oil_pan', 'หยิบขวดน้ำมัน เทลงกระทะ แล้วเก็บกลับ', 4.8, [at(.52, 'oil_contact'), at(.9, 'oil_returned')]),
    p('butter_pan', 'หยิบเนยจากถาดแล้ววางลงกระทะ', 4, [at(.58, 'butter_contact')]),
  ];
  if (order.menu === 'egg') {
    list.push(p('crack_egg', 'หยิบไข่ ตอก และแยกเปลือกเหนือกระทะ', 4.4, [at(.38, 'egg_cracked'), at(.62, 'egg_contact')]));
  }
  if (order.menu === 'cheese') {
    list.push(
      p('toast_down', 'วางขนมปังทีละแผ่นในช่องย่างแยกกัน', 6, [
        at(.12, 'toast_picked', { slice: 0 }), at(.34, 'toast_contact', { slice: 0 }),
        at(.56, 'toast_picked', { slice: 1 }), at(.78, 'toast_contact', { slice: 1 }),
      ]),
      p('cook_front', 'ย่างขนมปังสองแผ่นในช่องของตัวเอง', 9),
      p('flip_toast', 'คีบกลับขนมปังทีละแผ่น', 5.8, [
        at(.16, 'toast_lifted', { slice: 0, action: 'flip' }), at(.32, 'toast_flipped', { slice: 0 }),
        at(.62, 'toast_lifted', { slice: 1, action: 'flip' }), at(.78, 'toast_flipped', { slice: 1 }),
      ]),
      p('add_cheese', 'วางเชดดาร์บนขนมปังแผ่นล่าง', 2.8, [at(.66, 'cheese_added')]),
      p('cook_back', 'ย่างอีกด้านและรอให้ชีสละลาย', 8.4),
      p('toast_plate', 'คีบขนมปังทีละแผ่นออกจากช่องย่าง', 7, [
        at(.18, 'toast_lifted', { slice: 0 }), at(.38, 'toast_plated', { slice: 0, location: 'plate' }),
        at(.62, 'toast_lifted', { slice: 1 }), at(.84, 'toast_plated', { slice: 1, location: 'board' }),
      ]),
      p('assemble_cheese', 'ประกบขนมปังที่ย่างเสร็จแล้วบนจาน', 3.4, [at(.18, 'toast_lifted', { slice: 1, action: 'assemble' }), at(.78, 'cheese_assembled')]),
    );
  } else list.push(
    p('toast_down', 'หยิบขนมปังจากตะกร้าแล้ววางลงย่าง', 3.3, [at(.16, 'toast_picked', { slice: 0 }), at(.6, 'toast_contact')]),
    p('cook_front', order.menu === 'egg' ? 'เฝ้าไข่ พร้อมเช็กขนมปังด้านแรก' : 'ย่างขนมปังด้านแรก', 10.5),
    p('flip_toast', 'กลับขนมปังอีกด้านด้วยอุปกรณ์', 3.2, [at(.30, 'toast_lifted', { slice: 0, action: 'flip' }), at(.57, 'toast_flipped')]),
    p('cook_back', 'รอจนผิวขนมปังเหลืองกรอบ', 9.5),
    p('toast_plate', 'ย้ายขนมปังลงจาน', 5.4, [at(.34, 'toast_lifted'), at(.78, 'toast_plated')]),
  );
  if (order.menu === 'egg') {
    list.push(p('grip_turner', 'จับด้ามตะหลิวและประคองกระทะ', 1.4, [at(.6, 'turner_gripped')]));
    if (order.gripWillBlock) list.push(p('grip_retry', 'ปรับข้อมือ แล้วจับด้ามอีกครั้ง', 2, [at(.08, 'grip_blocked'), at(.82, 'grip_retried')]));
    // The source animation is 24 fps: frame 47 contact, 53 lift, 104 toast.
    // This phase deliberately keeps its authored 5.5 s regardless of chef pace.
    list.push(phase('transfer_egg', 'ค่อย ๆ ย้ายไข่ลงบนขนมปัง', 5.5, [
      at((47 - 1) / 24 / 5.5, 'turner_contact'),
      at((53 - 1) / 24 / 5.5, 'egg_lifted'),
      at((104 - 1) / 24 / 5.5, 'egg_plated'),
      at((119 - 1) / 24 / 5.5, 'turner_withdrawn'),
    ]));
  }
  if (order.menu === 'cheese') list.push(p('cut_cheese', 'หยิบมีด ผ่าชีสย่าง แล้วเก็บมีด', 5, [at(.45, 'cheese_cut'), at(.78, 'cheese_stretched')]));
  if (order.menu === 'tomato') {
    list.push(p('slice_tomato', 'หยิบมะเขือเทศแล้วหั่น 6 แว่นบนเขียง', 7.2, [at(.18, 'tomato_taken'), ...Array.from({ length: 6 }, (_, i) => at(.46 + i * .08, 'tomato_cut', { slice: i + 1 }))]));
    list.push(p('assemble_tomato', 'หยิบมะเขือเทศทีละแว่นเรียงบนขนมปัง', 5, [at(.86, 'tomato_plated')]));
  }
  list.push(
    p('garnish', 'หยิบเกลือ พริกไทย และสมุนไพรมาใช้', order.menu === 'tomato' ? 11 : 9, [
      at(.28, 'salt_contact'), at(.50, 'pepper_contact'),
      ...(order.menu === 'tomato' ? [at(.65, 'basil_picked'), ...[.75,.84,.93].map((f,i) => at(f,'basil_placed',{leaf:i+1}))] : []),
      at(order.menu === 'tomato' ? .97 : .90, 'garnish_contact'),
    ]),
    p('lift_plate', 'สอดนิ้วรองจานแล้วยก', 2.4, [at(.62, 'plate_lifted')]),
    p('serve_plate', 'ก้าวไปวางจานที่โต๊ะส่ง', 3.8, [at(.2, 'footstep'), at(.68, 'plate_table_contact'), at(.86, 'chef_released_plate')]),
    p('cleanup', 'เก็บอุปกรณ์ เตรียมรับใบต่อไป', 3.2, [at(.6, 'cleanup_complete')]),
  );
  return list;
}

/** One server follows its own queue while the chef continues cooking. */
function servicePhases(order, durationScale = 1) {
  const p = (id, label, duration, events = []) => phase(id, label, duration * order.workingPace * durationScale, events);
  const list = [p('server_pickup', 'พนักงานเข้ารับจานหลังเชฟปล่อย', 3.6, [at(.16, 'footstep'), at(.52, 'server_plate_contact'), at(.76, 'server_plate_lifted')])];
  if (order.pathWillBlock) list.push(p('server_reroute', 'พนักงานปรับเส้นทางไปโต๊ะเดิม', 2, [at(.08, 'route_blocked'), at(.7, 'route_replanned')]));
  list.push(
    p('server_walk', 'พนักงานเดินตามทางเดินไปโต๊ะลูกค้า', [6.0,6.4,8.7][order.index], [.08,.22,.36,.50,.64,.78,.92].map(f => at(f, 'footstep'))),
    p('customer_receive', 'วางจานบนโต๊ะให้ลูกค้า', 3.2, [at(.54, 'customer_plate_contact'), at(.78, 'order_delivered')]),
    p('server_return', 'พนักงานกลับตามทางเดินมารอที่เคาน์เตอร์', 7, [.1,.3,.5,.7,.9].map(f=>at(f,'footstep'))),
  );
  return list;
}

/** Read-only state-shaped delivery views for world/plate renderers. The live chef
 * state is never swapped during server events, so its camera and HUD stay put. */
export function serviceStateForOrder(state, index) {
  if (state.serviceView && state.index === index) return state;
  const order = state.orders[index];
  const job = state.services?.find(service => service.index === index);
  if (!order || !job) return null;
  return { ...state, serviceView: true, index, currentOrder: order,
    food: job.food, phase: job.phase, service: job,
    ticket: { visible: false, clipped: false, side: 'front' },
  };
}
export function activeServiceState(state) {
  if (state.serviceView) return state;
  return state.service ? serviceStateForOrder(state, state.service.index) : null;
}

export class MorningSimulation {
  constructor(config = {}, onEvent = null) {
    this.onEvent = typeof onEvent === 'function' ? onEvent : typeof config.onEvent === 'function' ? config.onEvent : null;
    this._run = 0;
    this._updating = false;
    this._generation = 0;
    this.reset(config);
  }

  reset(overrides = {}) {
    this.config = { ...DEFAULTS, ...(this.config || {}), ...overrides };
    delete this.config.onEvent;
    this.config.day = Number.isFinite(Number(this.config.day)) ? CLAMP(Math.floor(Number(this.config.day)), 1, Number.MAX_SAFE_INTEGER) : 1;
    this.config.orderCount = Math.max(1, Math.min(3, Math.floor(Number(this.config.orderCount) || 3)));
    this.config.deadlineScale = Math.max(.001, Number(this.config.deadlineScale) || 1);
    this.config.heatMultiplier = CLAMP(Number(this.config.heatMultiplier) || 1, .05, 3);
    this.config.closingDuration = Math.max(3, Number(this.config.closingDuration) || 3);
    // Optional stress-test scale; creator controls leave the single server at 1×.
    this.config.serviceDurationScale = CLAMP(Number(this.config.serviceDurationScale) || 1, .1, 30);
    if (!['calm', 'standard', 'rush'].includes(this.config.difficulty)) this.config.difficulty = 'standard';
    if (overrides.orderCount != null && overrides.target == null) this.config.target = 80 * this.config.orderCount;
    this.config.target = CLAMP(Number(this.config.target) || 240, 1, 100 * this.config.orderCount);
    this._run++;
    this._generation++;
    this._sequence = 0;
    this._servicePlans = new Map();
    this._chefFinished = false;
    this._blockedPhase = null;
    this._started = false;
    this._resumeStatus = 'running';
    const random = randomGenerator(this.config.seed);
    const difficulty = this.config.difficulty;
    const orders = ['egg', 'cheese', 'tomato'].slice(0, this.config.orderCount).map((menu, index) => {
      const paceRoll = random(), heatRoll = random(), placementRoll = random();
      const workingPace = difficulty === 'calm' ? .98 : difficulty === 'rush' ? .94 + paceRoll * .16 : .97 + paceRoll * .08;
      // The held recipe and separate toast contacts now have real screen time.
      // Rush retains tight, seed-sensitive deadlines without making every day
      // fail simply because those necessary actions became physically longer.
      // Credit only the extra authored handling time: the shorter reading
      // offsets part of the staged seasoning/knife reaches. This keeps the
      // existing rush challenge from becoming harder just because hands now
      // follow physically clear paths; heat and placement difficulty stay intact.
      const handlingAllowance = difficulty === 'rush' ? (menu === 'tomato' ? 3.4 : 1.2) * workingPace : 0;
      const timeLimit = (MENU[menu].timeLimit * (difficulty === 'rush' ? .44 : 1) + handlingAllowance) * this.config.deadlineScale;
      return {
        id: `MC-${hashSeed(this.config.seed).toString(36)}-${index + 1}`,
        customerId: `customer-${index + 1}`, customerName: CUSTOMER_NAMES[index],
        plateId: `plate-${index + 1}`, table: index + 1, index, menu, recipe: MENU[menu],
        status: 'queued', outcome: null, timeLimit, timer: timeLimit, remaining: timeLimit,
        acceptedAt: null, expiresAt: null, expiredAt: null, customerClearAt: null, handoffAt: null, deliveredAt: null,
        score: 0, scoreBreakdown: { completion: 0, cooking: 0, plating: 0 },
        workingPace,
        heatSetting: (.72 + (heatRoll - .5) * (difficulty === 'calm' ? .025 : difficulty === 'rush' ? .22 : .09)) * this.config.heatMultiplier,
        placementError: difficulty === 'calm' ? .006 + placementRoll * .008 : difficulty === 'rush' ? .015 + placementRoll * .055 : .007 + placementRoll * .025,
        gripWillBlock: Boolean(this.config.gripBlocked), pathWillBlock: Boolean(this.config.pathBlocked),
        gripRetries: 0, routeRetries: 0, chefReleased: false, serverHolding: false,
        finalFood: null, food: freshFood(menu),
      };
    });
    this.state = {
      seed: this.config.seed, day: this.config.day, difficulty, run: this._run, status: 'ready', time: 0, elapsed: 0,
      score: 0, target: this.config.target, maxScore: orders.length * 100,
      index: 0, orders, currentOrder: orders[0], food: orders[0].food,
      phase: null, visual: {}, ticket: { visible: false, clipped: false, side: 'front' },
      chef: { station: 'stove', holding: null, finished: false },
      services: [], service: null, pass: { orderId: null },
      server: { state: 'waiting', orderId: null, carryingOrderId: null, route: 'direct', progress: 0 },
      customers: orders.map(o => ({ id: o.customerId, table: o.table, name: o.customerName, status: 'queued' })),
      events: [], lastEvent: null, lastMessage: 'พร้อมเปิดร้าน',
      diagnostics: { gripRetries: 0, routeRetries: 0, expired: 0, duplicateActions: 0, callbackErrors: [] },
      closingStartedAt: null, completedAt: null, reachedTarget: false,
    };
    this._phases = orderPhases(orders[0]);
    this._phaseIndex = 0;
    this._enterPhase(this._phases[0], true);
    return this.state;
  }

  launch() {
    if (this.state.status === 'running' || this.state.status === 'closing' || this.state.status === 'complete') return false;
    const wasReady = this.state.status === 'ready';
    const generation = this._generation;
    this.state.status = wasReady ? 'running' : this._resumeStatus;
    this._started = true;
    this._emit(wasReady ? 'shift_started' : 'shift_resumed');
    if (wasReady && generation === this._generation && this.state.status === 'running') this._emit('phase_changed', { next: this.state.phase.id });
    return true;
  }

  pause() {
    if (!['running', 'closing'].includes(this.state.status)) return false;
    this._resumeStatus = this.state.status;
    this.state.status = 'paused';
    this._emit('shift_paused');
    return true;
  }

  /** Advance both lanes to every contact/deadline boundary; dt cannot skip work. */
  update(dt) {
    if (this._updating || !Number.isFinite(dt) || dt <= 0 || !['running', 'closing'].includes(this.state.status)) return this.state;
    this._updating = true;
    const generation = this._generation;
    const active = () => generation === this._generation && ['running', 'closing'].includes(this.state.status);
    let remaining = dt;
    let iterations = 0;
    try {
      while (remaining > EPS && active()) {
        if (++iterations > 4096) throw new Error('Simulation exceeded its bounded transition budget.');
        this._settleLanes();
        if (!active()) break;
        const s = this.state, current = s.currentOrder;
        const spec = this._phaseSpec, chefPhase = s.phase;
        const waiting = ['wait_for_pass', 'waiting_service'].includes(spec.id);
        const nextEvent = spec.events[this._eventIndex];
        const eventAt = nextEvent ? nextEvent.fraction * spec.duration : Infinity;
        const untilEvent = Math.max(0, eventAt - chefPhase.elapsed);
        const untilEnd = waiting ? Infinity : Math.max(0, spec.duration - chefPhase.elapsed);
        const service = s.service;
        const servicePlan = service && this._servicePlans.get(service.orderId);
        const serviceSpec = servicePlan && servicePlan.phases[servicePlan.index];
        const servicePhase = service?.phase;
        const serviceEvent = serviceSpec?.events[servicePlan.eventIndex];
        const serviceEventAt = serviceEvent ? serviceEvent.fraction * serviceSpec.duration : Infinity;
        const untilServiceEvent = servicePhase ? Math.max(0, serviceEventAt - servicePhase.elapsed) : Infinity;
        const untilServiceEnd = servicePhase ? Math.max(0, serviceSpec.duration - servicePhase.elapsed) : Infinity;
        const ticking = current && current.acceptedAt !== null && current.handoffAt === null && !current.outcome;
        const untilDeadline = ticking ? Math.max(0, current.timer) : Infinity;
        const untilWarning = ticking && !current.warned && current.timer > 15 ? current.timer - 15 : Infinity;
        const step = Math.min(remaining, untilEvent, untilEnd, untilServiceEvent, untilServiceEnd, untilDeadline, untilWarning);
        let handledBoundary = false;
        if (step > EPS) {
          this._integrate(step);
          s.time += step; s.elapsed = s.time;
          chefPhase.elapsed += step;
          if (servicePhase) servicePhase.elapsed += step;
          remaining -= step;
          if (ticking) current.timer = current.remaining = Math.max(0, current.expiresAt - s.time);
          this._visual();
        }
        // Expiration wins an exact tie with the chef's handoff. The independent
        // server still processes its own contacts at that same instant.
        if (ticking && current.timer <= EPS) {
          handledBoundary = true;
          this._expireOrder();
          if (!active()) break;
        }
        if (ticking && !current.outcome && !current.warned && current.timer <= 15 + EPS) {
          handledBoundary = true;
          current.warned = true;
          this._emit('order_time_warning', { remaining: current.timer });
          if (!active()) break;
        }
        if (nextEvent && spec === this._phaseSpec && chefPhase.elapsed >= eventAt - EPS) {
          handledBoundary = true;
          this._eventIndex++;
          this._contact(nextEvent.type, nextEvent.detail);
          if (!active()) break;
        }
        if (serviceEvent && s.service === service && service.phase === servicePhase && servicePhase.elapsed >= serviceEventAt - EPS) {
          handledBoundary = true;
          servicePlan.eventIndex++;
          this._serviceContact(service, serviceEvent.type, serviceEvent.detail);
          if (!active()) break;
        }
        if (!waiting && spec === this._phaseSpec && chefPhase.elapsed >= spec.duration - EPS) {
          handledBoundary = true;
          this._advancePhase();
          if (!active()) break;
        }
        if (service && s.service === service && service.phase === servicePhase && servicePhase.elapsed >= serviceSpec.duration - EPS) {
          handledBoundary = true;
          this._advanceService(service);
          if (!active()) break;
        }
        this._settleLanes();
        if (step <= EPS && !handledBoundary) break;
      }
      if (generation === this._generation) this._visual();
    } finally {
      this._updating = false;
    }
    return this.state;
  }

  _integrate(dt) {
    // Food belongs to its order for its entire lifetime, including service.
    // The scored finalFood snapshot is never changed by cooling or delivery.
    for (const order of this.state.orders) {
      const food = order.food;
      const oldHeat = food.heat;
      const decay = Math.exp(-dt / 4);
      const heatDose = food.heatTarget * dt + (oldHeat - food.heatTarget) * 4 * (1 - decay);
      food.heat = CLAMP(food.heatTarget + (oldHeat - food.heatTarget) * decay, 0, 2);
      if (food.butter > 0) {
        const melted = Math.min(food.butter, heatDose * .18);
        food.butter -= melted;
        food.butterFilm = CLAMP(food.butterFilm + melted);
      }
      if (food.eggLocation === 'pan') {
        food.eggDose += heatDose;
        food.eggDoneness = CLAMP(food.eggDose / 26, 0, 1.8);
      }
      for (const toast of food.toasts) {
        if (!toast.onHeat) continue;
        toast.dose[toast.side] += heatDose;
        toast.sides[toast.side] = CLAMP(toast.dose[toast.side] / 10.4, 0, 1.8);
      }
      syncToastFood(food);
      // A thin cheddar slice melts only after it actually touches hot bread.
      if (food.cheeseAdded && food.toasts[0].onHeat) food.cheeseMelt = CLAMP(food.cheeseMelt + heatDose / 8, 0, 1.5);
      const moisture = food.eggLocation === 'pan' ? .44 + .5 * (1 - CLAMP(food.eggDoneness)) : food.toastOnHeat ? .36 : food.butterFilm > 0 ? .13 : 0;
      food.sizzle = CLAMP(food.heat * moisture);
    }
  }

  _contact(type, detail = {}) {
    const s = this.state, o = s.currentOrder, f = s.food;
    const generation = this._generation;
    const customer = s.customers[o.index];
    switch (type) {
      case 'order_accepted':
        if (o.acceptedAt !== null) return this._duplicate(type);
        o.acceptedAt = s.time; o.expiresAt = s.time + o.timeLimit; o.status = 'cooking';
        s.ticket.visible = true; customer.status = 'seated'; break;
      case 'ticket_clipped': s.ticket.clipped = true; break;
      case 'recipe_opened': s.ticket.side = 'recipe'; break;
      case 'recipe_closed': s.ticket.side = 'front'; break;
      case 'heat_started': f.heatTarget = CLAMP(o.heatSetting, 0, 2); break;
      case 'oil_contact': f.oilFilm = 1; break;
      case 'butter_contact': f.butter = 1; break;
      case 'egg_contact': f.eggLocation = 'pan'; break;
      case 'cheese_added': f.cheeseAdded = true; break;
      case 'cheese_assembled':
        f.cheeseAssembled = true; f.toasts[1].location = 'plate'; f.plated = true; syncToastFood(f); break;
      case 'toast_picked': f.toasts[detail.slice ?? 0].location = 'hand'; syncToastFood(f); break;
      case 'toast_contact': {
        const toast = f.toasts[detail.slice ?? 0];
        toast.location = 'grill'; toast.onHeat = true; toast.side = 0; syncToastFood(f); break;
      }
      case 'toast_flipped': {
        const toast = f.toasts[detail.slice ?? 0];
        toast.side = 1; toast.location = 'grill'; toast.onHeat = true; syncToastFood(f); break;
      }
      case 'toast_lifted': {
        const toast = f.toasts[detail.slice ?? 0];
        toast.onHeat = false; toast.location = 'hand'; syncToastFood(f); break;
      }
      case 'toast_plated': f.toasts[detail.slice ?? 0].location = detail.location || 'plate'; syncToastFood(f); break;
      case 'turner_gripped': s.chef.holding = o.gripWillBlock ? null : 'turner'; break;
      case 'grip_blocked': s.chef.holding = null; break;
      case 'grip_retried':
        o.gripRetries++; s.diagnostics.gripRetries++; s.chef.holding = 'turner'; break;
      case 'egg_lifted': f.eggLocation = 'turner'; f.eggOnTurner = true; break;
      case 'egg_plated': f.eggLocation = 'toast'; f.eggOnTurner = false; f.plated = true; break;
      case 'turner_withdrawn': s.chef.holding = null; break;
      case 'cheese_cut': f.cheeseCut = true; break;
      case 'tomato_cut': f.tomatoCuts = Math.max(f.tomatoCuts, detail.slice || 0); break;
      case 'tomato_taken': f.tomatoTaken = true; break;
      case 'tomato_plated': f.tomatoPlated = true; f.plated = true; break;
      case 'salt_contact': f.salted = true; break;
      case 'pepper_contact': f.peppered = true; break;
      case 'basil_picked': f.basilPicked = true; break;
      case 'basil_placed': f.basilLeaves = Math.max(f.basilLeaves, detail.leaf || 0); break;
      case 'garnish_contact': f.seasoning = f.salted && f.peppered; break;
      case 'plate_lifted': f.plateLocation = 'chef'; s.chef.holding = 'plate'; break;
      case 'plate_table_contact':
        if (o.outcome || o.handoffAt !== null) return this._duplicate(type);
        if (!(o.timer > 0) || !f.plated) return this._expireOrder();
        if (s.pass.orderId !== null) throw new Error('The service pass can hold only one plate.');
        s.pass.orderId = o.id;
        o.handoffAt = s.time; o.status = 'at_pass'; o.outcome = 'success';
        o.scoreBreakdown = scoreQuality(o, f);
        o.score = o.scoreBreakdown.completion + o.scoreBreakdown.cooking + o.scoreBreakdown.plating;
        f.plateLocation = 'pass'; o.finalFood = JSON.parse(JSON.stringify(f)); s.score += o.score;
        s.reachedTarget = s.score >= s.target; f.plateLocation = 'pass'; f.heatTarget = 0;
        detail = { ...detail, score: o.score, components: { ...o.scoreBreakdown }, plateId: o.plateId };
        break;
      case 'chef_released_plate':
        o.chefReleased = true; s.chef.holding = null;
        this._enqueueService(o); break;
      case 'cleanup_complete': s.ticket.visible = false; s.ticket.clipped = false; f.heatTarget = 0; break;
    }
    this._visual();
    this._emit(type, detail);
    if (generation === this._generation && this.state.status === 'running') this._settleLanes();
  }

  _duplicate(type) {
    this.state.diagnostics.duplicateActions++;
    this._emit('duplicate_action_prevented', { action: type });
  }

  _expireOrder() {
    const o = this.state.currentOrder;
    if (o.outcome) return;
    o.outcome = 'expired'; o.status = 'expired'; o.timer = o.remaining = 0;
    o.expiredAt = this.state.time;
    const clearanceDuration = CUSTOMER_EXIT_CLEARANCE[o.index];
    o.customerClearAt = o.expiredAt + clearanceDuration;
    o.score = 0; o.finalFood = JSON.parse(JSON.stringify(this.state.food));
    this.state.diagnostics.expired++;
    this.state.food.heatTarget = 0;
    for (const toast of this.state.food.toasts) toast.onHeat = false;
    syncToastFood(this.state.food);
    this.state.chef.holding = null; this.state.customers[o.index].status = 'left';
    // Install cleanup before notifying subscribers; a subscriber can safely reset.
    this._phases = [phase('cleanup', 'เก็บจานและรอให้ลูกค้าออกก่อนรับคนถัดไป', clearanceDuration, [at(2.2 / clearanceDuration, 'cleanup_complete')])];
    this._phaseIndex = 0;
    this._blockedPhase = null;
    this._enterPhase(this._phases[0], true);
    this._emit('order_expired', { score: 0 });
  }

  _enterPhase(spec, silent = false) {
    this._phaseSpec = spec; this._eventIndex = 0;
    this.state.phase = { id: spec.id, label: spec.label, duration: spec.duration, elapsed: 0, progress: 0, frame: 1 };
    this.state.lastMessage = spec.label;
    if (spec.id === 'arrival') this.state.customers[this.state.index].status = 'ordering';
    this._visual();
    if (!silent) this._emit('phase_changed', { next: spec.id });
  }

  _advancePhase() {
    const s = this.state;
    if (s.phase.id === 'closing') {
      s.status = 'complete'; s.completedAt = s.time;
      s.phase.progress = 1;
      this._emit('shift_complete', { score: s.score, target: s.target, reachedTarget: s.reachedTarget });
      return;
    }
    this._phaseIndex++;
    if (this._phaseIndex < this._phases.length) {
      const next = this._phases[this._phaseIndex];
      // Keep the finished dish on its board until the single pass is clear.
      // Its deadline keeps running during this wait, just as during cooking.
      if (next.id === 'lift_plate' && s.pass.orderId !== null) {
        this._blockedPhase = next;
        this._enterPhase(phase('wait_for_pass', 'Waiting for the service pass', 1));
      } else this._enterPhase(next);
      return;
    }
    if (s.index + 1 < s.orders.length) {
      s.index++;
      s.currentOrder = s.orders[s.index];
      s.food = s.currentOrder.food;
      s.ticket = { visible: false, clipped: false, side: 'front' };
      s.chef.holding = null;
      this._phases = orderPhases(s.currentOrder); this._phaseIndex = 0;
      this._enterPhase(this._phases[0]);
    } else {
      this._chefFinished = true; s.chef.finished = true;
      this._enterPhase(phase('waiting_service', 'The kitchen is ready · finishing service', 1));
    }
  }

  _enqueueService(order) {
    if (this.state.services.some(job => job.orderId === order.id)) throw new Error('An order cannot enter service twice.');
    if (order.outcome !== 'success' || this.state.pass.orderId !== order.id || !order.chefReleased) throw new Error('Service requires a supported, released plate on the pass.');
    const job = {
      orderId: order.id, index: order.index, plateId: order.plateId,
      food: order.food, status: 'queued', queuedAt: this.state.time,
      startedAt: null, completedAt: null,
      phase: { id: 'server_queue', label: 'Waiting on the service pass', duration: 1, elapsed: 0, progress: 0, frame: 1 },
    };
    this.state.services.push(job);
    this._servicePlans.set(order.id, { phases: servicePhases(order, this.config.serviceDurationScale), index: 0, eventIndex: 0 });
  }

  _startNextService() {
    const s = this.state;
    if (s.service || s.status !== 'running') return;
    const job = s.services.find(candidate => candidate.status === 'queued');
    if (!job) return;
    const plan = this._servicePlans.get(job.orderId);
    job.status = 'active'; job.startedAt = s.time; s.service = job;
    s.server.orderId = job.orderId; s.server.carryingOrderId = null; s.server.route = 'direct';
    this._enterServicePhase(job, plan.phases[0]);
  }

  _enterServicePhase(job, spec) {
    const plan = this._servicePlans.get(job.orderId);
    plan.eventIndex = 0;
    job.phase = { id: spec.id, label: spec.label, duration: spec.duration, elapsed: 0, progress: 0, frame: 1 };
    const server = this.state.server;
    if (spec.id === 'server_pickup') server.state = 'approaching';
    if (spec.id === 'server_reroute') server.state = 'rerouting';
    if (spec.id === 'server_walk') server.state = 'carrying';
    if (spec.id === 'customer_receive') server.state = 'placing';
    if (spec.id === 'server_return') server.state = 'returning';
    this._visual();
    this._emit('service_phase_changed', { next: spec.id }, { order: this.state.orders[job.index], phase: spec.id, lane: 'service' });
  }

  _serviceContact(job, type, detail = {}) {
    const s = this.state, o = s.orders[job.index], f = job.food;
    const context = { order: o, phase: job.phase.id, lane: 'service' };
    switch (type) {
      case 'server_plate_contact':
        if (!o.chefReleased || o.handoffAt === null || s.pass.orderId !== o.id) throw new Error('Server touched a plate before supported release.');
        s.server.orderId = o.id; break;
      case 'server_plate_lifted':
        if (!o.chefReleased || o.handoffAt === null || s.pass.orderId !== o.id || s.server.carryingOrderId !== null) throw new Error('Server lifted an unsupported plate.');
        o.serverHolding = true; f.plateLocation = 'server'; s.pass.orderId = null;
        s.server.state = 'carrying'; s.server.carryingOrderId = o.id; break;
      case 'route_blocked': s.server.state = 'rerouting'; break;
      case 'route_replanned':
        o.routeRetries++; s.diagnostics.routeRetries++; s.server.route = 'around-chair'; s.server.state = 'carrying'; break;
      case 'customer_plate_contact':
        if (s.server.carryingOrderId !== o.id) throw new Error('A plate reached the wrong customer.');
        f.plateLocation = 'customer'; break;
      case 'order_delivered':
        if (o.deliveredAt !== null) {
          s.diagnostics.duplicateActions++;
          this._emit('duplicate_action_prevented', { action: type }, context); return;
        }
        if (o.outcome !== 'success' || f.plateLocation !== 'customer') throw new Error('Delivery requires a successfully handed-off plate.');
        o.deliveredAt = s.time; o.status = 'delivered'; o.serverHolding = false;
        s.customers[o.index].status = 'served'; s.server.state = 'placing'; s.server.carryingOrderId = null;
        detail = { ...detail, customerId: o.customerId, table: o.table, plateId: o.plateId, score: o.score }; break;
    }
    this._visual();
    this._emit(type, detail, context);
  }

  _advanceService(job) {
    const s = this.state, plan = this._servicePlans.get(job.orderId);
    plan.index++;
    if (plan.index < plan.phases.length) {
      this._enterServicePhase(job, plan.phases[plan.index]);
      return;
    }
    job.status = 'complete'; job.completedAt = s.time;
    job.phase = { id: 'service_complete', label: 'Service complete', duration: 1, elapsed: 1, progress: 1, frame: 1 };
    s.service = null;
    s.server.state = 'waiting'; s.server.orderId = null; s.server.carryingOrderId = null; s.server.progress = 0;
    this._visual();
    this._emit('service_complete', { plateId: job.plateId }, { order: s.orders[job.index], phase: 'service_complete', lane: 'service' });
  }

  _settleLanes() {
    const generation = this._generation;
    const running = () => generation === this._generation && this.state.status === 'running';
    if (!running()) return;
    this._startNextService();
    if (!running()) return;
    if (this._blockedPhase && this.state.pass.orderId === null) {
      const next = this._blockedPhase; this._blockedPhase = null;
      this._enterPhase(next);
      if (!running()) return;
    }
    const s = this.state;
    if (!this._chefFinished || s.service || s.pass.orderId !== null || s.services.some(job => job.status !== 'complete')) return;
    if (s.orders.some(order => !order.outcome || (order.outcome === 'success' && order.deliveredAt === null))) throw new Error('Closing attempted before every successful plate reached its customer.');
    s.status = 'closing'; this._resumeStatus = 'closing'; s.closingStartedAt = s.time;
    s.reachedTarget = s.score >= s.target;
    this._enterPhase(phase('closing', s.reachedTarget ? 'จบกะแล้ว · ถึงเป้าหมายวันนี้' : 'จบกะแล้ว · พรุ่งนี้เริ่มใหม่ได้', this.config.closingDuration));
    if (generation === this._generation) this._emit('shift_closing', { score: s.score, target: s.target, reachedTarget: s.reachedTarget });
  }

  _visual() {
    const s = this.state;
    if (!s.phase) return;
    const id = s.phase.id, p = ['wait_for_pass', 'waiting_service'].includes(s.phase.id) ? 0 : CLAMP(s.phase.elapsed / s.phase.duration);
    s.phase.progress = p; s.phase.frame = Math.floor(s.phase.elapsed * 24) + 1;
    let focus = 'pan', leftPose = 'rest', rightPose = 'rest', tool = null, station = 'stove';
    if (['arrival', 'accept_order'].includes(id)) { focus = 'customer'; rightPose = id === 'accept_order' ? 'pinch' : 'rest'; }
    if (['clip_ticket', 'read_recipe'].includes(id)) { focus = 'ticket'; rightPose = 'pinch'; }
    if (['butter_pan', 'crack_egg'].includes(id)) { rightPose = 'pinch'; leftPose = id === 'crack_egg' ? 'pinch' : 'rest'; }
    if (['toast_down', 'flip_toast', 'toast_plate', 'add_cheese', 'assemble_cheese', 'assemble_tomato', 'garnish'].includes(id)) rightPose = 'pinch';
    if (['grip_turner', 'grip_retry', 'transfer_egg'].includes(id)) { leftPose = 'handle'; rightPose = 'handle'; tool = 'turner'; }
    if (id === 'transfer_egg' && p > .48) focus = 'plate';
    if (['slice_tomato', 'cut_cheese'].includes(id)) { focus = 'board'; leftPose = 'pinch'; rightPose = 'handle'; tool = 'knife'; }
    if (['garnish', 'toast_plate', 'assemble_tomato'].includes(id)) focus = 'plate';
    if (['lift_plate', 'serve_plate'].includes(id)) { focus = 'plate'; rightPose = 'support'; leftPose = 'support'; station = id === 'serve_plate' ? 'pass' : 'plating'; }
    if (id === 'wait_for_pass') { focus = 'plate'; station = 'plating'; }
    if (id === 'waiting_service') { focus = 'pan'; station = 'stove'; }
    if (id === 'closing') focus = 'overview';
    s.visual = { focus, station, tool, leftPose, rightPose, hands: { leftPose, rightPose }, ticketSide: s.ticket.side, frame: s.phase.frame, progress: p };
    s.chef.station = station;
    if (s.service) {
      const servicePhase = s.service.phase;
      servicePhase.progress = CLAMP(servicePhase.elapsed / servicePhase.duration);
      servicePhase.frame = Math.floor(servicePhase.elapsed * 24) + 1;
      s.server.progress = servicePhase.progress;
    } else s.server.progress = 0;
    // A stable, non-blinking warning state is used by both 2D HUD and ticket.
    s.timerWarning = Boolean(s.currentOrder?.acceptedAt !== null && s.currentOrder?.timer <= 15 && !s.currentOrder?.outcome);
  }

  _emit(type, detail = {}, context = null) {
    const order = context?.order || this.state.currentOrder;
    const event = {
      type, time: this.state.time, sequence: ++this._sequence, run: this._run,
      orderId: order?.id || null, menu: order?.menu || null,
      phase: context?.phase || this.state.phase?.id || null, detail,
      ...(context?.lane ? { lane: context.lane } : {}),
    };
    this.state.events.push(event);
    if (this.state.events.length > 512) this.state.events.shift();
    this.state.lastEvent = event;
    try { this.onEvent?.(event); }
    catch (error) {
      this.state.diagnostics.callbackErrors.push(String(error?.message || error));
      if (this.state.diagnostics.callbackErrors.length > 8) this.state.diagnostics.callbackErrors.shift();
    }
    return event;
  }

  /** Read-only JSON audit snapshot suitable for a creator's download button. */
  audit() {
    return JSON.parse(JSON.stringify({
      game: 'Morning Counter', schemaVersion: 1, config: this.config,
      status: this.state.status, elapsed: this.state.time,
      score: this.state.score, target: this.state.target, reachedTarget: this.state.reachedTarget,
      closingStartedAt: this.state.closingStartedAt, completedAt: this.state.completedAt,
      orders: this.state.orders, services: this.state.services, pass: this.state.pass,
      diagnostics: this.state.diagnostics, events: this.state.events,
    }));
  }
}

export function createSimulation(config = {}, onEvent = null) { return new MorningSimulation(config, onEvent); }

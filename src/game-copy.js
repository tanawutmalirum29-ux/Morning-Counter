/**
 * English copy for everything inside the game/capture. Creator controls keep
 * their own Thai labels; never draw simulation labels or customer names here.
 */
const recipes = Object.freeze({
  egg: Object.freeze({
    id: 'egg', name: 'Sunny-side toast', english: 'SUNNY-SIDE TOAST',
    ingredients: Object.freeze(['Sourdough', 'One egg', 'Butter & olive oil', 'Sea salt & pepper']),
    steps: Object.freeze([
      'Warm the pan with oil and butter.',
      'Fry the egg and toast both sides of the bread.',
      'Slide the egg onto the toast. Season and serve.',
    ]),
  }),
  cheese: Object.freeze({
    id: 'cheese', name: 'Golden grilled cheese', english: 'GOLDEN GRILLED CHEESE',
    ingredients: Object.freeze(['Two sourdough slices', 'Cheddar', 'Butter & olive oil', 'Sea salt & pepper']),
    steps: Object.freeze([
      'Toast two slices in separate grill slots.',
      'Flip each slice. Add cheese and finish toasting.',
      'Stack, cut in half, season and serve.',
    ]),
  }),
  tomato: Object.freeze({
    id: 'tomato', name: 'Tomato & basil toast', english: 'TOMATO & BASIL TOAST',
    ingredients: Object.freeze(['Sourdough', 'Six tomato slices', 'Three basil leaves', 'Olive oil, salt & pepper']),
    steps: Object.freeze([
      'Toast both sides of the sourdough.',
      'Slice the tomato and arrange six rounds.',
      'Add basil, season lightly and serve.',
    ]),
  }),
});

const phases = Object.freeze({
  arrival: 'A new guest arrives',
  accept_order: 'Take the next order',
  clip_ticket: 'Clip the order ticket',
  read_recipe: 'Read the recipe',
  heat_pan: 'Warm the cooking surface',
  oil_pan: 'Oil the cooking surface',
  butter_pan: 'Melt a pat of butter',
  crack_egg: 'Crack the egg into the pan',
  add_cheese: 'Add cheddar to the open toast',
  assemble_cheese: 'Stack the toasted sandwich',
  toast_down: 'Lay the bread on the grill',
  cook_front: 'Let the first side turn golden',
  flip_toast: 'Turn the toast',
  cook_back: 'Toast the other side',
  toast_plate: 'Lift the toast onto the plate',
  grip_turner: 'Grip the pan and spatula',
  grip_retry: 'Adjust the grip',
  transfer_egg: 'Slide the egg onto the toast',
  cut_cheese: 'Cut the grilled cheese',
  slice_tomato: 'Slice six rounds of tomato',
  assemble_tomato: 'Arrange the tomato slices',
  garnish: 'Season and finish the plate',
  lift_plate: 'Lift the finished plate',
  serve_plate: 'Set the plate on the pass',
  wait_for_pass: 'Keep the next plate ready',
  waiting_service: 'Finishing service',
  server_pickup: 'The server collects the plate',
  server_reroute: 'Take the clear route',
  server_walk: 'Carry the plate to the guest',
  customer_receive: 'Serve the right table',
  server_return: 'Return to the counter',
  cleanup: 'Clear the worktop',
  closing: 'The morning, well spent',
});

const customers = Object.freeze(['Alex', 'Jamie', 'Sam']);
export const gameMenu = id => recipes[id] || recipes.egg;
export const customerName = index => customers[index] || `Guest ${Number(index) + 1 || 1}`;
export function phaseLabel(id) {
  return phases[id] || 'Prepare the next little ritual';
}

export function gameStatus(state) {
  if (state.status === 'ready') return 'Ready for the first order';
  if (state.status === 'paused') return 'Taking a little break';
  if (state.status === 'complete') return state.reachedTarget ? 'Daily goal reached. Thank you!' : 'A fresh start tomorrow.';
  if (state.status === 'closing') return 'All orders settled. Closing the café.';
  if (state.phase?.id === 'waiting_service') return phaseLabel('waiting_service');
  if (state.currentOrder?.outcome === 'expired') return 'Time is up. Clear the missed order.';
  return phaseLabel(state.phase?.id);
}

/** A separate, quiet service line never replaces the chef's active task. */
export function gameServiceStatus(state) {
  if (['ready', 'closing', 'complete'].includes(state.status)) return '';
  const job = state.service || state.services?.find(service => service.status === 'queued');
  if (!job) return '';
  const table = String(state.orders[job.index].table).padStart(2, '0');
  if (job.status === 'queued') return `Table ${table} is ready on the pass`;
  if (job.phase.id === 'server_return') return `Table ${table} served`;
  if (job.phase.id === 'server_pickup') return `Collecting the plate for table ${table}`;
  return `Serving table ${table}`;
}

export function gameAriaLabel(state) {
  const service = gameServiceStatus(state), status = gameStatus(state);
  return `Morning Counter. Day ${state.day||1}. ${status}${/[.!?]$/.test(status) ? '' : '.'} ${service ? service + '. ' : ''}Score ${state.score} of ${state.maxScore || 300}. ${state.orders.filter(order => order.status === 'delivered').length} of ${state.orders.length} dishes served.`;
}

/** Notices rendered over a hosted game must follow the capture language too. */
export function hostedNotice(message) {
  if (!/[\u0e00-\u0e7f]/.test(message)) return message;
  if (/3 มิติ|ภาพสำรอง/.test(message)) return '3D is unavailable in this browser. The illustrated backup is ready to play.';
  if (/ระบบภาพ/.test(message)) return 'Graphics paused. Reload the café to continue.';
  if (/เริ่มบันทึกไม่ได้|บันทึกคลิปไม่สำเร็จ/.test(message)) return 'Recording could not start. Check the capture and sound controls.';
  if (/เชื่อม Studio/.test(message)) return 'The Studio connection could not be completed.';
  if (/เสียง/.test(message)) return 'Tap inside the game to enable sound.';
  if (/กะใหม่/.test(message)) return 'A new shift is ready. Start when you are.';
  if (/เก็บคลิปเรียบร้อย/.test(message)) return 'Recording saved. Preview or download it from the creator controls.';
  if (/พักกะ/.test(message)) return 'Your shift is paused. Resume when you return.';
  return 'Please check the creator controls to continue.';
}

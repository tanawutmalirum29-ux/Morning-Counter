// Creator information lives in DOM/Hosted UI, never in the recorded canvas.
// Read the two independent work lanes without changing simulation state.
const STATUS = Object.freeze({ ready: 'พร้อมเปิดร้าน', running: 'กำลังให้บริการ', paused: 'พักกะ', closing: 'กำลังสรุปกะ', complete: 'จบกะแล้ว' });
const DIFFICULTY = Object.freeze({ calm: 'เช้าสบาย ๆ', standard: 'เช้าปกติ', rush: 'ช่วงเร่งรีบ' });

export const SHIFT_MONITOR_FIELDS = Object.freeze([
  { id: 'status', label: 'สถานะร้าน' },
  { id: 'shiftTime', label: 'เวลาในกะ / ออเดอร์' },
  { id: 'currentOrder', label: 'ออเดอร์ของเชฟ' },
  { id: 'chefAction', label: 'เชฟกำลังทำอะไร' },
  { id: 'serviceAction', label: 'พนักงานเสิร์ฟ' },
  { id: 'shiftResult', label: 'ผลของกะ' },
].map(Object.freeze));

function clock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function phaseProgress(phase) {
  const duration = Math.max(0, Number(phase.duration) || 0);
  const elapsed = Math.min(duration, Math.max(0, Number(phase.elapsed) || 0));
  const percent = Math.round(Math.max(0, Math.min(1, Number(phase.progress) || 0)) * 100);
  return `${elapsed.toFixed(1)}/${duration.toFixed(1)} วิ · ${percent}%`;
}

export function shiftMonitor(state) {
  const orders = state.orders;
  const order = state.currentOrder;
  const service = state.service;
  const served = orders.filter(candidate => candidate.deliveredAt !== null).length;
  const failed = orders.filter(candidate => candidate.outcome && candidate.outcome !== 'success').length;
  const settled = ['closing', 'complete'].includes(state.status);
  const deadline = settled ? 'ออเดอร์ครบแล้ว'
    : order.acceptedAt === null ? 'ยังไม่เริ่มจับเวลาออเดอร์'
    : order.outcome ? 'ออเดอร์นี้ปิดแล้ว'
    : `ออเดอร์เหลือ ${clock(order.remaining)}`;
  const orderStatus = order.status === 'delivered' ? 'ถึงโต๊ะแล้ว'
    : order.outcome === 'success' ? 'ส่งต่อให้พนักงานแล้ว'
    : order.outcome ? 'ยกเลิกออเดอร์แล้ว'
    : order.acceptedAt === null ? 'รอรับออเดอร์' : 'กำลังทำอาหาร';
  let chef = `${state.phase.label} · ${phaseProgress(state.phase)}`;
  if (state.status === 'ready') chef = 'รอเริ่มกะ แล้วรับใบออเดอร์จากลูกค้า';
  else if (settled) chef = 'ทำงานครัวครบแล้ว';
  else if (state.chef.finished || state.phase.id === 'waiting_service') chef = 'งานครัวครบแล้ว · รอพนักงานเสิร์ฟให้ครบ';
  else if (state.phase.id === 'wait_for_pass') chef = 'รอเคาน์เตอร์ว่างก่อนส่งจานถัดไป';
  else if (state.status === 'paused') chef = `พักไว้ที่: ${chef}`;

  let server = settled ? `งานเสิร์ฟเสร็จแล้ว · ส่งถึงโต๊ะ ${served} จาน` : 'รออาหารที่เคาน์เตอร์';
  if (service) {
    const delivery = orders[service.index];
    server = `${delivery.index + 1}/${orders.length} · ${delivery.recipe.name} · โต๊ะ ${delivery.table} · ${service.phase.label} · ${phaseProgress(service.phase)}`;
    if (state.status === 'paused') server = `พักไว้ที่: ${server}`;
  }
  const queued = state.services.filter(job => job.status === 'queued').length;
  if (queued) server += ` · รอเสิร์ฟ ${queued} จาน`;

  return {
    status: `วันที่ ${state.day} · ${STATUS[state.status] || state.status} · ${DIFFICULTY[state.difficulty] || state.difficulty}`,
    shiftTime: `ผ่านไป ${clock(state.time)} · ${deadline}`,
    currentOrder: `${order.index + 1}/${orders.length} · ${order.recipe.name} · ${order.customerName} · โต๊ะ ${order.table} · ${orderStatus}`,
    chefAction: chef,
    serviceAction: server,
    shiftResult: `เสิร์ฟ ${served}/${orders.length} จาน · ยกเลิก ${failed} · ${state.score}/${state.maxScore} คะแนน · เป้าหมาย ${state.target}${settled ? (state.reachedTarget ? ' · ถึงเป้าหมายแล้ว' : ' · ยังไม่ถึงเป้าหมาย') : ''}`,
  };
}

export function createShiftStatusControls(readState) {
  return SHIFT_MONITOR_FIELDS.map(({ id, label }) => ({
    id, label, group: 'เหตุการณ์ในร้าน', kind: 'status',
    read: () => shiftMonitor(readState())[id],
  }));
}

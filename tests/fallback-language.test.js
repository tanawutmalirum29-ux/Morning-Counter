import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { CAFE } from '../src/cafe-world.js';
import { KITCHEN_ANCHORS } from '../src/chef-kitchen.js';
import { CanvasKitchenScene } from '../src/fallback-scene.js';
import { MorningSimulation,activeServiceState,serviceStateForOrder } from '../src/simulation.js';

function captureScene(layout = {}) {
  const calls = { text: [], toast: [], egg: [], hand: [], plate: [], steam: [], stock: [], bottle: [], utensil: [], lines: [] };
  const clipStack = []; let pathRect = null;
  const context = new Proxy({
    clipBottom: Infinity,
    save() { clipStack.push(this.clipBottom); },
    restore() { this.clipBottom = clipStack.pop() ?? Infinity; },
    beginPath() { pathRect = null; },
    rect(x, y, width, height) { pathRect = [x, y, width, height]; },
    clip() { if (pathRect) this.clipBottom = Math.min(this.clipBottom, pathRect[1] + pathRect[3]); },
    lineTo(...args) { calls.lines.push(args); },
    fillText(value) { calls.text.push(String(value)); },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    bezierCurveTo(...args) { calls.steam.push(args); },
  }, { get(target, key) { return key in target ? target[key] : () => {}; } });
  // The native background is irrelevant to dynamic geometry and language.
  // Supplying an image sentinel avoids browser/document dependencies here.
  const scene = Object.assign(Object.create(CanvasKitchenScene.prototype), {
    canvas: { width: 720, height: 1280 }, ctx: context,
    backgrounds: { portrait: {} }, layout, lastRun: -1,
  });
  for (const name of ['toast', 'egg', 'hand', 'plate', 'stock', 'bottle', 'utensil']) {
    scene[`_${name}`] = (_context, ...args) => calls[name].push(args);
  }
  return {
    scene,
    render(state) {
      for (const entries of Object.values(calls)) entries.length = 0;
      scene.render(state);
      return calls;
    },
  };
}

test('fallback starts with empty cookware, without finished food, chef hands or steam', () => {
  const renderer = captureScene();
  const simulation = new MorningSimulation();
  const calls = renderer.render(simulation.state);
  for (const name of ['toast', 'egg', 'hand', 'steam']) assert.equal(calls[name].length, 0, name);
  assert.equal(calls.plate.length, 1, 'Only the empty preparation plate is present');
});

test('fallback copy and physical contacts follow the same completed shift', () => {
  const renderer = captureScene(), seen = new Set(), cutHeights = [], returned = new Set();
  let simulation;
  simulation = new MorningSimulation({ gripBlocked: true, pathBlocked: true }, event => {
    if (!['phase_changed', 'service_phase_changed', 'tomato_cut', 'garnish_contact'].includes(event.type)) return;
    const state = simulation.state, calls = renderer.render(state);
    const eventOrder=state.orders.find(order=>order.id===event.orderId),view=event.lane==='service'?serviceStateForOrder(state,eventOrder.index):state;
    seen.add(`${event.lane||'chef'}/${view.index}/${view.phase.id}`);
    assert.equal(calls.text.some(value => /[\u0e00-\u0e7f]/.test(value)), false, event.phase);
    if (event.type === 'tomato_cut') {
      assert.equal(calls.hand.length, 1, 'The knife is held at each real cut contact');
      cutHeights.push(calls.hand[0][1]);
    }
    if (event.type === 'garnish_contact') {
      const after = structuredClone(state); after.phase.progress = .999;
      assert.equal(renderer.render(after).hand.length, 0, 'Seasoning hand withdraws after the final contact');
    }
    if (event.type==='service_phase_changed'&&event.phase === 'server_return') {
      returned.add(event.orderId);
      assert.equal(calls.plate.length, state.index + 1, 'Delivered plates remain only at their tables');
      const outgoing=renderer.scene.lastFrame.plates.find(plate=>plate.id===eventOrder.plateId);
      assert.equal(outgoing.owner,'customer');
      assert.ok(outgoing.radius<40,'The outgoing plate is on its distant table while the chef uses a new plate.');
    }
  });
  simulation.launch(); simulation.update(999);
  assert.equal(simulation.state.status, 'complete');
  assert.deepEqual(simulation.state.diagnostics.callbackErrors, []);
  assert.ok(seen.size > 65);
  assert.equal(cutHeights.length, 6);
  assert.ok(cutHeights.every(y => Math.abs(y - cutHeights[0]) < .001), 'All six cuts meet the same board surface');
  assert.equal(returned.size,3,'All three background returns render without replacing the chef task.');
});

const v2Layout = JSON.parse(fs.readFileSync(new URL('../public/assets/fallback-layout.json', import.meta.url), 'utf8'));
function stateAt(phase, menu = 'egg') {
  const sim = new MorningSimulation(); sim.launch();
  let guard = 0;
  while ((sim.state.phase.id !== phase || sim.state.currentOrder.menu !== menu) && guard++ < 3000) sim.update(.10);
  assert.ok(guard < 3000, `Reached ${menu}/${phase}`);
  return structuredClone(sim.state);
}

test('v2 fallback starts with stocked pantry, one of each tool, empty dishes and guests waiting at the entrance', () => {
  const renderer = captureScene(v2Layout), sim = new MorningSimulation(), calls = renderer.render(sim.state), frame = renderer.scene.lastFrame;
  assert.equal(frame.schemaVersion, 2);
  assert.equal(frame.zoom, 1, 'Ready shows the whole counter');
  assert.deepEqual(frame.guests.map(g => g.seated), [false, false, false]);
  assert.ok(frame.guests.every(g => g.position[0] < -2.8));
  assert.equal(frame.inventory.filter(item => item.name === 'bread').length, 4);
  assert.equal(frame.inventory.filter(item => item.name === 'butter').length, 3);
  assert.equal(frame.inventory.filter(item => item.name === 'egg').length, 1);
  assert.equal(frame.inventory.filter(item => item.name === 'basil').length, 3);
  assert.deepEqual(frame.tools.map(tool => tool.name).sort(), ['knife', 'oil', 'pepper', 'salt', 'tongs', 'turner']);
  assert.ok(frame.tools.every(tool => tool.owner === 'counter'));
  assert.equal(frame.plates.length, 3, 'The preparation plate and two spare plates are real shift inventory');
  assert.equal(new Set(frame.plates.map(plate => plate.id)).size, 3);
  for (const name of ['toast', 'egg', 'hand', 'steam']) assert.equal(calls[name].length, 0, name);
});

test('oil and seasonings leave their homes, pour from the held container, and return without duplicates', () => {
  const renderer = captureScene(v2Layout), oil = stateAt('oil_pan'), garnish = stateAt('garnish');
  for (const [name, state, useAt, returnAt] of [['oil', oil, .56, .96], ['salt', garnish, .28, .96], ['pepper', garnish, .50, .96]]) {
    const home = v2Layout.portrait.points[name].map((n, i) => n * (i ? 1280 : 720));
    state.phase.progress = useAt;
    const calls = renderer.render(state), frame = renderer.scene.lastFrame, tool = frame.tools.find(item => item.name === name);
    assert.equal(calls.bottle.filter(([id]) => id === name).length, 1, `${name} has one visible container`);
    assert.equal(tool.owner, 'chef');
    assert.ok(Math.hypot(tool.position[0] - home[0], tool.position[1] - home[1]) > 8, `${name} visibly leaves its home`);
    assert.ok(calls.hand.length > 0, `${name} is held`);
    assert.equal(name === 'oil' ? frame.oilStream : frame.seasoning, true);
    state.phase.progress = returnAt;
    const returned = renderer.render(state), rested = renderer.scene.lastFrame.tools.find(item => item.name === name);
    assert.equal(rested.owner, 'counter');
    assert.deepEqual(rested.position, home);
    assert.equal(returned.hand.length, 0, 'Hands withdraw after returning the container');
  }
});

test('v2 delivery preserves all three plate identities, follows specific tables and never restocks consumed bread', () => {
  const renderer = captureScene(v2Layout), deliveredBread = [], plateTables = new Set();
  let sim;
  sim = new MorningSimulation({}, event => {
    if (!['phase_changed', 'service_phase_changed', 'order_accepted', 'order_delivered'].includes(event.type)) return;
    renderer.render(sim.state); const frame = renderer.scene.lastFrame;
    assert.equal(frame.plates.length, 3, 'One preparation/delivered plate per order including remaining stack');
    assert.equal(new Set(frame.plates.map(plate => plate.id)).size, 3, 'No copied plate during service or return');
    if (event.type === 'order_accepted') assert.equal(frame.guests[sim.state.index].seated, false, 'Acceptance starts a real walk to the chair');
    for (const plate of frame.plates.filter(item => item.owner === 'customer')) {
      const target = v2Layout.portrait.points[`table${plate.table}`].map((n, i) => n * (i ? 1280 : 720));
      assert.ok(Math.hypot(plate.position[0] - target[0], plate.position[1] - target[1]) < .002);
      plateTables.add(plate.table);
    }
    if (event.type === 'order_delivered') deliveredBread.push(frame.inventory.filter(item => item.name === 'bread').length);
  });
  sim.launch(); sim.update(999);
  assert.deepEqual(sim.state.diagnostics.callbackErrors, []);
  assert.deepEqual(deliveredBread, [3, 1, 0]);
  assert.deepEqual([...plateTables].sort(), [1, 2, 3]);
});

test('fallback keeps the outgoing dish and next preparation plate independent, with a chef-focused camera',()=>{
  const sim=new MorningSimulation();sim.launch();let guard=0;
  while(!(sim.state.index===1&&activeServiceState(sim.state)?.phase.id==='server_walk')&&guard++<10000)sim.update(.02);
  assert.ok(guard<10000);
  const renderer=captureScene(v2Layout);renderer.render(sim.state);
  const frame=renderer.scene.lastFrame,outgoing=frame.plates.find(plate=>plate.id===sim.state.orders[0].plateId),next=frame.plates.find(plate=>plate.id===sim.state.orders[1].plateId);
  assert.equal(frame.plates.length,3);assert.equal(new Set(frame.plates.map(plate=>plate.id)).size,3);
  assert.equal(outgoing.owner,'server');assert.equal(next.owner,'board');
  assert.ok(Math.hypot(outgoing.position[0]-next.position[0],outgoing.position[1]-next.position[1])>15);
  assert.equal(frame.service.orderId,sim.state.orders[0].id);assert.equal(frame.service.carrying,true);
  const a=structuredClone(sim.state),b=structuredClone(sim.state);
  for(const state of [a,b])state.phase={...state.phase,id:'oil_pan',progress:.56};
  a.service.phase.progress=.05;b.service.phase.progress=.95;
  const first=captureScene(v2Layout),last=captureScene(v2Layout);first.render(a);last.render(b);
  assert.equal(first.scene.lastFrame.zoom,last.scene.lastFrame.zoom);
  assert.deepEqual(first.scene.lastFrame.camera,last.scene.lastFrame.camera,'Only the chef task controls framing.');
  const firstPlate=first.scene.lastFrame.plates.find(plate=>plate.id===a.orders[0].plateId),lastPlate=last.scene.lastFrame.plates.find(plate=>plate.id===b.orders[0].plateId);
  assert.ok(Math.hypot(firstPlate.position[0]-lastPlate.position[0],firstPlate.position[1]-lastPlate.position[1])>20,'The waiter still actually moves while the camera stays with the chef.');
});

test('fallback egg fall meets the new contact time continuously and never duplicates the egg',()=>{
  const renderer=captureScene(v2Layout),state=stateAt('crack_egg');
  state.ticket.visible=false; // Exclude the illustrated recipe thumbnail.
  state.phase.progress=.6199;state.food.eggLocation='none';
  const before=renderer.render(state).egg.map(values=>[...values]);
  state.phase.progress=.62;state.food.eggLocation='pan';
  const after=renderer.render(state).egg;
  assert.equal(before.length,1);assert.equal(after.length,1);
  assert.ok(Math.hypot(before[0][0]-after[0][0],before[0][1]-after[0][1])<.1,'The falling egg reaches the exact pan position.');
  assert.ok(Math.abs(before[0][2]-after[0][2])<.1,'The falling egg does not jump in scale at contact.');
});

test('an expired final dish is discarded once while earlier service continues through closing',()=>{
  const sim=new MorningSimulation({serviceDurationScale:12});sim.launch();let guard=0;
  while(sim.state.orders[2].outcome!=='expired'&&guard++<10000)sim.update(.1);
  assert.ok(guard<10000,'The last dish expires while waiting for the occupied pass.');
  assert.equal(sim.state.index,2);assert.equal(sim.state.phase.id,'cleanup');
  assert.ok(activeServiceState(sim.state),'An earlier successful delivery is still active.');
  assert.equal(sim.state.food.plated,true);
  const expiredId=sim.state.currentOrder.plateId,renderers=[captureScene(v2Layout),captureScene()];
  const initial=renderers.map(renderer=>{
    renderer.render(sim.state);
    const plate=renderer.scene.lastFrame.plates.find(item=>item.id===expiredId);
    assert.ok(plate,'The actual dish remains visible at the start of its discard.');
    assert.equal(plate.owner,'discard');return [...plate.position];
  });
  sim.update(.8-sim.state.phase.elapsed);
  renderers.forEach((renderer,i)=>{
    renderer.render(sim.state);const plate=renderer.scene.lastFrame.plates.find(item=>item.id===expiredId);
    assert.ok(plate);assert.ok(Math.hypot(plate.position[0]-initial[i][0],plate.position[1]-initial[i][1])>20,'The dish moves during the short cleanup, not the longer guest departure hold.');
  });
  sim.update(.9);
  assert.equal(sim.state.phase.id,'cleanup');assert.ok(sim.state.phase.progress<.2);
  const seen=new Set();
  while(sim.state.status!=='complete'&&guard++<20000){
    seen.add(sim.state.phase.id);
    for(const renderer of renderers){
      const calls=renderer.render(sim.state),plates=renderer.scene.lastFrame.plates;
      assert.equal(plates.some(item=>item.id===expiredId),false,`Discarded dish must remain absent during ${sim.state.phase.id}.`);
      assert.equal(calls.plate.length,2,'Both successful dishes remain; the discarded dish does not reappear.');
      assert.equal(new Set(plates.map(item=>item.id)).size,2);
    }
    sim.update(.25);
  }
  assert.equal(sim.state.status,'complete');assert.ok(seen.has('waiting_service'));assert.ok(seen.has('closing'));
  for(const renderer of renderers){renderer.render(sim.state);assert.equal(renderer.scene.lastFrame.plates.some(item=>item.id===expiredId),false);}
});

test('source image is fitted without stretching at nonstandard portrait aspect ratios', () => {
  const renderer = captureScene(v2Layout), sim = new MorningSimulation();
  renderer.scene.canvas.width = 390; renderer.scene.canvas.height = 844;
  renderer.render(sim.state);
  assert.equal(renderer.scene.lastFrame.fit, Math.min(390 / 720, 844 / 1280));
  assert.equal(renderer.scene.lastFrame.zoom, 1);
});


test('foreground counter and own tabletop actually clip actors below their projected far edges', () => {
  const renderer = captureScene(v2Layout), actors = [], view = v2Layout.portrait;
  const camera = new PerspectiveCamera(view.camera.fov, view.width / view.height, .025, 40);
  camera.position.fromArray(view.camera.position); camera.lookAt(new Vector3(...view.camera.target)); camera.updateMatrixWorld(true);
  const screenY = point => (1 - new Vector3(...point).project(camera).y) * view.height / 2;
  renderer.scene._actor = (context, pose, _project, index, options) => {
    actors.push({ pose, index, options, clipBottom: context.clipBottom });
    return { position: pose.position.toArray(), seated: pose.sit > .98 };
  };
  renderer.render(new MorningSimulation().state);
  const server = actors.find(actor => actor.options.server), edge = screenY([server.pose.position.x, CAFE.counter.top, CAFE.counter.minZ]);
  assert.ok(Math.abs(server.clipBottom - edge) < 1e-8, 'Actual Canvas clipping ends at the far worktop edge');
  assert.ok(screenY([server.pose.position.x, .07, server.pose.position.z]) > server.clipBottom, 'Leg geometry falls outside the visible clip');
  assert.ok(screenY([server.pose.position.x, 1.58, server.pose.position.z]) < server.clipBottom, 'Head and upper body stay visible');
  actors.length = 0;
  renderer.render(stateAt('cook_front'));
  const guest = actors.find(actor => actor.index === 0), table = CAFE.tables[0];
  assert.ok(guest.pose.sit > .98);
  const tableEdge = screenY([table[0], table[1], table[2] - CAFE.tableRadius]);
  assert.ok(Math.abs(guest.clipBottom - tableEdge) < 1e-8, 'A seated guest cannot paint legs over the tabletop');
  assert.ok(screenY([guest.pose.position.x, 1.245, guest.pose.position.z]) < guest.clipBottom, 'Seated face remains visible');
});

test('held oil sweeps both sides of the real cooking surface and butter melts on that same surface', () => {
  const renderer = captureScene(v2Layout), view = v2Layout.portrait;
  const camera=new PerspectiveCamera(view.camera.fov,view.width/view.height,.025,40);
  camera.position.fromArray(view.camera.position);camera.lookAt(new Vector3(...view.camera.target));camera.updateMatrixWorld(true);
  const screen=position=>{const p=new Vector3(...position).project(camera);return[(p.x+1)*view.width/2,(1-p.y)*view.height/2];};
  for (const menu of ['egg', 'cheese', 'tomato']) {
    const surface = view.points[menu === 'egg' ? 'pan' : 'grill'].map((n, i) => n * (i ? view.height : view.width));
    const oil = stateAt('oil_pan', menu),center=KITCHEN_ANCHORS[menu==='egg'?'pan':'grill'],landings=[];
    for(const progress of Array.from({length:41},(_,i)=>.46+i*.005)){
      oil.phase.progress=progress;
      const poured=renderer.render(oil),frame=renderer.scene.lastFrame;
      assert.equal(frame.oilStream,true);
      assert.ok(poured.lines.some(([x,y])=>Math.abs(x-frame.oilTarget[0])<1e-8&&Math.abs(y-frame.oilTarget[1])<1e-8),'The stream terminates at its moving contact point.');
      const local=frame.oilWorldTarget.map((value,i)=>value-center[i]);landings.push(local);
      assert.ok(Math.abs(local[1]-(menu==='egg'?-.0028:.0002))<1e-8);
      assert.equal(frame.oilContact,progress>=.52,'The falling stream reaches the floor at the shared oil_contact time.');
      if(menu==='egg')assert.ok(Math.hypot(local[0],local[2])<.114,'Oil stays inside the pan floor.');
      else assert.ok(Math.abs(local[0])<=.139&&Math.abs(local[2])<=.111,'Oil stays on the grill.');
    }
    assert.ok(Math.max(...landings.map(p=>p[0]))-Math.min(...landings.map(p=>p[0]))>(menu==='egg'?.17:.20),'The sweep reaches both sides, including both cheese slots.');
    assert.ok(Math.max(...landings.map(p=>p[2]))-Math.min(...landings.map(p=>p[2]))>(menu==='egg'?.12:.15),'The bottle traces the depth of the surface as well.');
    const butter = stateAt('butter_pan', menu); butter.phase.progress = .65; butter.food.butter = .8;
    const melted = renderer.render(butter);
    const landing=screen([center[0]-.020,center[1]+(menu==='egg'?-.003:0)+.009*.8,center[2]+.010]);
    assert.ok(melted.stock.some(([name, x, y]) => name === 'butter' && Math.abs(x - landing[0]) < 1e-8 && Math.abs(y - landing[1]) < 1e-8), `${menu} butter melts on the same surface`);
  }
});

test('Canvas shows two loose cheese slices in distinct grill slots and transfers each before stacking',()=>{
  const renderer=captureScene(v2Layout),sim=new MorningSimulation();sim.launch();
  const reach=predicate=>{let guard=0;while(!predicate(sim.state)&&guard++<20000)sim.update(.02);assert.ok(guard<20000);renderer.render(sim.state);return structuredClone(renderer.scene.lastFrame);};
  const first=reach(state=>state.currentOrder.menu==='cheese'&&state.phase.id==='toast_down'&&state.phase.progress>=.20);
  assert.equal(first.breads.length,1);assert.equal(first.breads[0].owner,'hand');
  assert.equal(first.inventory.filter(item=>item.name==='bread').length,2,'Only the picked slice leaves the basket.');
  const front=reach(state=>state.currentOrder.menu==='cheese'&&state.phase.id==='cook_front');
  assert.equal(front.breads.length,2);assert.equal(new Set(front.breads.map(item=>item.id)).size,2);
  assert.deepEqual(front.breads.map(item=>item.slot),[0,1]);
  const separation=Math.hypot(...front.breads[0].position.map((value,i)=>value-front.breads[1].position[i]));
  assert.ok(separation>front.breads[0].radius+front.breads[1].radius,'The two whole slices have a visible gap between their grill slots.');
  const flip=reach(state=>state.currentOrder.menu==='cheese'&&state.phase.id==='flip_toast'&&state.phase.progress>=.23);
  assert.equal(flip.breads[0].owner,'hand');assert.equal(flip.breads[1].owner,'grill');
  assert.deepEqual(flip.breads[1].position,front.breads[1].position,'Flipping the first slice leaves the other slice on its own slot.');
  assert.ok(flip.breads[0].position[1]<front.breads[0].position[1]-2,'The turned slice lifts visibly off the grill.');
  const staged=reach(state=>state.currentOrder.menu==='cheese'&&state.phase.id==='assemble_cheese'&&state.phase.progress<.18);
  assert.deepEqual(staged.breads.map(item=>item.owner),['plate','board']);
  assert.ok(Math.hypot(...staged.breads[0].position.map((value,i)=>value-staged.breads[1].position[i]))>20);
  const assembled=reach(state=>state.currentOrder.menu==='cheese'&&state.food.cheeseAssembled);
  assert.deepEqual(assembled.breads.map(item=>item.owner),['plate','plate']);
  assert.ok(Math.abs(assembled.breads[0].position[0]-assembled.breads[1].position[0])<.1,'Only the assembly contact stacks the two slices.');
  assert.equal(assembled.inventory.filter(item=>item.name==='bread').length,1);
});

test('Canvas reads the physical held recipe before clipping, with no floating recipe panel',()=>{
  const renderer=captureScene(v2Layout),state=stateAt('read_recipe');
  state.phase.progress=.5;state.ticket.side='recipe';
  const calls=renderer.render(state),frame=renderer.scene.lastFrame;
  assert.equal(frame.ticket.owner,'chef');assert.equal(frame.ticket.side,'front');assert.equal(frame.ticket.reading,true);assert.equal(frame.ticket.held,true);
  assert.equal(state.ticket.clipped,false);assert.equal(calls.hand.length,2,'Both hands support the paper at its edges.');
  assert.equal(calls.text.filter(text=>text==='METHOD').length,1,'There is one method, printed on the actual order face.');
  assert.ok(calls.text.some(text=>text.startsWith('1. ')));assert.ok(calls.text.some(text=>text.startsWith('2. ')));assert.ok(calls.text.some(text=>text.startsWith('3. ')));
  assert.equal(calls.text.some(text=>/[\u0e00-\u0e7f]/.test(text)),false);
  assert.ok(frame.zoom>1,'The camera approaches the held recipe while it is read.');
  const clipped=stateAt('heat_pan'),clippedCalls=renderer.render(clipped);
  assert.equal(renderer.scene.lastFrame.ticket.owner,'rail');assert.equal(renderer.scene.lastFrame.ticket.side,'front');assert.equal(renderer.scene.lastFrame.ticket.held,false);
  assert.ok(clippedCalls.text.includes('METHOD'),'The method remains on the same face after clipping.');
  assert.notDeepEqual(renderer.scene.lastFrame.ticket.worldPosition,frame.ticket.worldPosition,'The same paper moves from hand to rail after reading.');
});

test('Canvas carries one real three-leaf bundle with one hand, then places each leaf without restocking',()=>{
  const renderer=captureScene(v2Layout),sim=new MorningSimulation();sim.launch();
  const reach=progress=>{let guard=0;while(!(sim.state.currentOrder.menu==='tomato'&&sim.state.phase.id==='garnish'&&sim.state.phase.progress>=progress)&&guard++<20000)sim.update(.02);assert.ok(guard<20000);const calls=renderer.render(sim.state);return{frame:structuredClone(renderer.scene.lastFrame),hands:calls.hand.length};};
  const approaching=reach(.60);
  assert.equal(approaching.frame.inventory.filter(item=>item.name==='basil').length,3);
  assert.equal(approaching.frame.herbs.length,0);
  assert.equal(approaching.frame.tools.find(item=>item.name==='pepper').owner,'counter','Pepper is returned before the hand reaches for basil.');
  assert.equal(approaching.hands,1);
  let heldState;
  for(const [progress,placed]of [[.68,0],[.76,1],[.85,2],[.94,3]]){
    const {frame,hands}=reach(progress);
    if(placed===0)heldState=structuredClone(sim.state);
    assert.equal(frame.inventory.filter(item=>item.name==='basil').length,0,'Picked leaves do not remain on the plant.');
    assert.equal(frame.herbs.length,3);assert.equal(new Set(frame.herbs.map(item=>item.id)).size,3);
    assert.equal(frame.herbs.filter(item=>item.owner==='plate').length,placed);
    assert.equal(frame.herbs.filter(item=>item.owner==='chef').length,3-placed);
    assert.equal(hands,1,'Only the right hand carries and releases the bundle.');
  }
  const expired=heldState;expired.currentOrder.outcome='expired';expired.currentOrder.expiredAt=expired.time-2.2;expired.phase={id:'cleanup',progress:.2,elapsed:2.2,duration:13.7};
  renderer.render(expired);
  assert.equal(renderer.scene.lastFrame.inventory.filter(item=>item.name==='basil').length,0,'Discarding a missed dish never resurrects picked stock.');
  assert.equal(renderer.scene.lastFrame.herbs.length,0);
});

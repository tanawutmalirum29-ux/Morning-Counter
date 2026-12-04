import test from 'node:test';
import assert from 'node:assert/strict';
import { MorningSimulation } from '../src/simulation.js';

const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≈ ${b}`);
function advanceUntil(sim,predicate,step=.02){
  for(let i=0;i<30000;i++){
    if(predicate(sim.state))return;
    sim.update(step);
  }
  assert.fail('The requested physical stage was not reached.');
}

test('the received ticket stays in the chef hand while reading, then turns front and clips',()=>{
  const contacts=[];let sim;
  sim=new MorningSimulation({orderCount:1},event=>{
    if(['order_accepted','recipe_opened','recipe_closed','ticket_clipped','heat_started'].includes(event.type))contacts.push({event,ticket:structuredClone(sim.state.ticket)});
  });
  sim.launch();
  advanceUntil(sim,state=>state.phase.id==='read_recipe'&&state.ticket.side==='recipe');
  assert.equal(sim.state.ticket.visible,true);
  assert.equal(sim.state.ticket.clipped,false);
  assert.ok(sim.state.phase.duration>=5.8,'The physical recipe has an intentional reading hold.');
  sim.pause();const held=structuredClone(sim.state.ticket),time=sim.state.time;sim.update(50);
  assert.deepEqual(sim.state.ticket,held);assert.equal(sim.state.time,time);
  sim.launch();sim.update(999);
  assert.deepEqual(contacts.map(entry=>entry.event.type),['order_accepted','recipe_opened','recipe_closed','ticket_clipped','heat_started']);
  assert.deepEqual(contacts.map(entry=>entry.ticket.clipped),[false,false,false,true,true]);
  assert.deepEqual(contacts.map(entry=>entry.ticket.side),['front','recipe','front','front','front']);
  const read=contacts[2].event.time-contacts[1].event.time;
  assert.ok(read>4.1&&read<4.6,'The recipe back remains readable for over four seconds at 1×.');
});

test('each cheese slice owns a grill slot, flip, heat history and final assembly contact',()=>{
  const events=[];let sim;
  sim=new MorningSimulation({},event=>{
    if(event.menu==='cheese'&&['toast_picked','toast_contact','toast_lifted','toast_flipped','cheese_added','toast_plated','cheese_assembled'].includes(event.type))events.push({event,food:structuredClone(sim.state.food)});
  });
  sim.launch();sim.update(999);
  const contacts=events.filter(entry=>entry.event.type==='toast_contact');
  assert.equal(contacts.length,2);
  assert.deepEqual(contacts.map(entry=>entry.event.detail.slice),[0,1]);
  assert.deepEqual(contacts[0].food.toasts.map(slice=>slice.location),['grill','basket']);
  assert.deepEqual(contacts[1].food.toasts.map(slice=>slice.location),['grill','grill']);
  assert.ok(contacts[1].food.toasts[0].sides[0]>0);assert.equal(contacts[1].food.toasts[1].sides[0],0);
  const flips=events.filter(entry=>entry.event.type==='toast_flipped');
  assert.deepEqual(flips.map(entry=>entry.event.detail.slice),[0,1]);
  assert.deepEqual(flips[0].food.toasts.map(slice=>slice.side),[1,0]);
  assert.deepEqual(flips[1].food.toasts.map(slice=>slice.side),[1,1]);
  assert.ok(events.filter(entry=>entry.event.time<=flips[1].event.time).every(entry=>entry.food.cheeseAssembled===false&&entry.food.cheeseMelt===0),'The two loose slices are toasted before cheese is added.');
  const added=events.find(entry=>entry.event.type==='cheese_added');
  assert.ok(added.event.time>flips[1].event.time);assert.equal(added.food.cheeseAdded,true);assert.equal(added.food.cheeseMelt,0);
  const plated=events.filter(entry=>entry.event.type==='toast_plated');
  assert.deepEqual(plated.map(entry=>entry.event.detail.location),['plate','board']);
  assert.deepEqual(plated[1].food.toasts.map(slice=>slice.location),['plate','board']);
  assert.equal(plated[1].food.plated,false,'Two separate slices are not yet a completed sandwich.');
  const assembled=events.find(entry=>entry.event.type==='cheese_assembled');
  assert.ok(assembled.event.time>plated[1].event.time);
  assert.deepEqual(assembled.food.toasts.map(slice=>slice.location),['plate','plate']);
  assert.ok(assembled.food.cheeseAssembled&&assembled.food.plated);
  assert.ok(assembled.food.toasts.every(slice=>slice.sides.every(side=>side>0)&&!slice.onHeat));
  assert.equal(sim.state.orders[1].outcome,'success');
});

test('an airborne slice stops browning while the other slice remains on its grill slot',()=>{
  const sim=new MorningSimulation();sim.launch();
  advanceUntil(sim,state=>state.currentOrder.menu==='cheese'&&state.phase.id==='flip_toast'&&state.phase.progress>=.19);
  const [lifted,resting]=sim.state.food.toasts;
  assert.equal(lifted.location,'hand');assert.equal(lifted.onHeat,false);
  assert.equal(resting.location,'grill');assert.equal(resting.onHeat,true);
  const liftedDose=[...lifted.dose],restingDose=resting.dose[0];
  sim.update(.2);
  assert.deepEqual(lifted.dose,liftedDose);
  assert.ok(resting.dose[0]>restingDose);
  advanceUntil(sim,state=>state.food.toasts[0].side===1);
  assert.equal(lifted.location,'grill');assert.equal(lifted.onHeat,true);
});

test('expiry turns off cooking without changing the physical location of picked or grilled bread',()=>{
  const reference=new MorningSimulation({orderCount:1});reference.launch();reference.update(1000);
  const order=reference.state.orders[0],eventTime=type=>reference.state.events.find(event=>event.type===type).time-order.acceptedAt;
  for(const [seconds,location]of [[(eventTime('toast_picked')+eventTime('toast_contact'))/2,'hand'],[eventTime('toast_contact')+2,'grill']]){
    const sim=new MorningSimulation({orderCount:1,deadlineScale:seconds/order.timeLimit});sim.launch();
    advanceUntil(sim,state=>state.currentOrder.outcome==='expired');
    assert.equal(sim.state.food.toasts[0].location,location);
    assert.equal(sim.state.food.toastLocation,location,'Turning the heat off does not put the bread back in the basket.');
    assert.equal(sim.state.food.toasts[0].onHeat,false);assert.equal(sim.state.food.toastOnHeat,false);
    const dose=[...sim.state.food.toasts[0].dose];sim.update(.2);assert.deepEqual(sim.state.food.toasts[0].dose,dose);
    assert.equal(sim.state.currentOrder.score,0);
  }
});

test('per-slice results remain deterministic across small and large simulation updates',()=>{
  const complete=step=>{const sim=new MorningSimulation({seed:'two-grill-slots',gripBlocked:true,pathBlocked:true});sim.launch();while(sim.state.status!=='complete')sim.update(step);return sim;};
  const coarse=complete(1000),fine=complete(1/60);
  assert.equal(coarse.state.score,fine.state.score);
  near(coarse.state.time,fine.state.time);
  const a=coarse.state.orders[1].finalFood,b=fine.state.orders[1].finalFood;
  a.toasts.forEach((slice,index)=>{
    assert.equal(slice.location,b.toasts[index].location);assert.equal(slice.side,b.toasts[index].side);
    slice.dose.forEach((value,side)=>near(value,b.toasts[index].dose[side]));
    slice.sides.forEach((value,side)=>near(value,b.toasts[index].sides[side]));
  });
  near(a.cheeseMelt,b.cheeseMelt);
});

test('day metadata validates input and survives reset while a next day starts with clean ownership',()=>{
  for(const [input,expected]of [[undefined,1],[-4,1],[0,1],[2.9,2],['4',4],[Infinity,1],[NaN,1]]){
    const sim=new MorningSimulation({day:input});assert.equal(sim.state.day,expected);assert.equal(sim.config.day,expected);
  }
  const sim=new MorningSimulation({day:7,seed:'day-seven'});sim.launch();sim.update(999);
  assert.equal(sim.state.status,'complete');sim.reset();assert.equal(sim.state.day,7);
  sim.reset({day:8,seed:'day-eight'});
  assert.equal(sim.state.day,8);assert.equal(sim.state.status,'ready');assert.equal(sim.state.score,0);assert.equal(sim.state.time,0);
  assert.equal(sim.state.services.length,0);assert.equal(sim.state.pass.orderId,null);
  assert.ok(sim.state.orders.every(order=>!order.food.basilPicked&&order.food.basilLeaves===0&&order.food.toasts.every(slice=>slice.location==='basket'&&slice.dose.every(value=>value===0))));
  assert.equal(sim.audit().config.day,8);
});

test('the basil bundle leaves the pot once and all three real leaves land before garnish completes',()=>{
  const contacts=[];let sim;
  sim=new MorningSimulation({},event=>{
    if(event.menu==='tomato'&&['pepper_contact','basil_picked','basil_placed','garnish_contact'].includes(event.type))contacts.push({event,food:structuredClone(sim.state.food),fraction:sim.state.phase.progress,duration:sim.state.phase.duration});
  });
  sim.launch();sim.update(1000);
  assert.deepEqual(contacts.map(entry=>entry.event.type),['pepper_contact','basil_picked','basil_placed','basil_placed','basil_placed','garnish_contact']);
  const picked=contacts[1];assert.equal(picked.food.basilPicked,true);assert.equal(picked.food.basilLeaves,0);near(picked.fraction,.65);
  assert.ok(picked.duration>=7.7,'The right hand has a full eight-second base sequence for seasoning and one herb trip.');
  assert.deepEqual(contacts.slice(2,5).map(entry=>entry.event.detail.leaf),[1,2,3]);
  assert.deepEqual(contacts.slice(2,5).map(entry=>entry.food.basilLeaves),[1,2,3]);
  contacts.slice(2,5).forEach((entry,index)=>near(entry.fraction,[.75,.84,.93][index]));
  assert.ok(contacts.slice(1,5).every(entry=>entry.food.seasoning===false));
  assert.equal(contacts[5].food.seasoning,true);near(contacts[5].fraction,.97);
  assert.equal(sim.state.orders[2].finalFood.basilLeaves,3);assert.equal(sim.state.orders[2].finalFood.basilPicked,true);
});

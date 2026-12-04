import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { MorningSimulation } from '../src/simulation.js';
import { sampleOrderGrip } from '../src/cafe-world.js';
import { sampleTicketPose, TICKET_SIZE, TICKET_HOME, TICKET_READING } from '../src/ticket-motion.js';

const pose=state=>sampleTicketPose(state,{
  donorGrip:sampleOrderGrip(state),
  handoffGrip:sampleOrderGrip({...state,time:state.currentOrder.acceptedAt??state.time,phase:{...state.phase,progress:.55,elapsed:state.phase.duration*.55}}),
});
function at(phase,progress){const sim=new MorningSimulation();sim.launch();for(let i=0;i<5000&&sim.state.phase.id!==phase;i++)sim.update(.005);assert.equal(sim.state.phase.id,phase);sim.update(Math.max(0,sim.state.phase.duration*progress-sim.state.phase.elapsed));return sim.state;}

test('the guest really pinches the same paper until the acceptance contact',()=>{
  for(const phase of ['arrival','accept_order'])for(const progress of [.1,.3,.54]){
    const state=at(phase,progress),paper=pose(state),donor=sampleOrderGrip(state);
    const contact=new Vector3(TICKET_SIZE[0]/2-.008,-TICKET_SIZE[1]/2+.018,0).applyQuaternion(paper.quaternion).add(paper.position);
    assert.ok(contact.distanceTo(donor.position)<1e-10);
    assert.equal(paper.owner,'customer');assert.ok(paper.visible);
  }
});

test('the paper and grip line remain continuous through handoff, reading and clipping',()=>{
  const sim=new MorningSimulation();sim.launch();let previous=pose(sim.state),previousPhase=sim.state.phase.id;
  const boundaries=new Set();
  while(sim.state.phase.id!=='heat_pan'){
    sim.update(.001);const current=pose(sim.state);
    assert.ok(current.position.distanceTo(previous.position)<.003,`${previousPhase}→${sim.state.phase.id} paper teleport`);
    if(sim.state.phase.id!==previousPhase)boundaries.add(`${previousPhase}/${sim.state.phase.id}`);
    previous=current;previousPhase=sim.state.phase.id;
  }
  for(const phase of ['arrival/accept_order','accept_order/read_recipe','read_recipe/clip_ticket','clip_ticket/heat_pan'])assert.ok(boundaries.has(phase));
  assert.ok(previous.position.distanceTo(new Vector3(...TICKET_HOME))<1e-10);
  assert.equal(previous.owner,'rail');
});

test('turning the recipe keeps both pinch contacts on the edge without crossing hands or covering the method',()=>{
  for(const progress of [.002,.05,.1,.18,.5,.9,.95,.999]){
    const state=at('read_recipe',progress),paper=pose(state);
    assert.ok(paper.position.distanceTo(new Vector3(...TICKET_READING))<1e-10);
    assert.equal(paper.held,true);assert.equal(paper.owner,'chef');assert.equal(state.ticket.clipped,false);
    assert.ok(paper.grips.left.x<paper.grips.right.x);
    for(const hand of ['left','right']){
      const local=paper.grips[hand].clone().sub(paper.position).applyQuaternion(paper.quaternion.clone().invert());
      assert.ok(Math.abs(local.y+.075)<1e-10&&Math.abs(local.z)<1e-10);
    }
    if(progress===.5){
      const backNormal=new Vector3(0,0,-1).applyQuaternion(paper.quaternion);
      const towardChef=new Vector3(0,.15,.23).normalize();
      assert.ok(backNormal.dot(towardChef)>.99,'The upright recipe back faces the reading camera');
      assert.ok(paper.grips.left.y>paper.position.y+.06,'Fingertips sit beside the heading, above the method');
    }
  }
});

test('the single physical ticket is cleared on the cleanup contact',()=>{
  const sim=new MorningSimulation({deadlineScale:.001});sim.launch();
  for(let i=0;i<5000&&!(sim.state.phase.id==='cleanup'&&sim.state.phase.elapsed>2.21);i++)sim.update(.01);
  assert.equal(sim.state.ticket.visible,false);assert.equal(pose(sim.state).visible,false);
});

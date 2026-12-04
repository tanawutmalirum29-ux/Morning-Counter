import { Vector3, Quaternion, Euler } from 'three';
import { CAFE } from './cafe-world.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const V=(...v)=>new Vector3(...v);
export const TICKET_SIZE=Object.freeze([.166,.234]);
export const TICKET_READING=Object.freeze([-.14,1.32,.17]);
export const TICKET_HOME=Object.freeze([CAFE.ticket[0],CAFE.ticket[1]-.13,CAFE.ticket[2]+.025]);
const readingTilt=-Math.atan2(.15,.23);
const readingQ=new Quaternion().setFromEuler(new Euler(readingTilt,0,0));
const identity=new Quaternion();

/** A single paper travels from the customer's pinch to the chef and the rail.
 *  The paper turns about its horizontal axis. Both hands follow the same
 *  lower edge without crossing; on the upright back their fingertips sit
 *  beside the heading, leaving all three recipe steps unobstructed.
 */
export function sampleTicketPose(state,{donorGrip,handoffGrip=donorGrip}={}){
  const phase=state.phase.id,p=clamp(state.phase.progress),home=V(...TICKET_HOME),reading=V(...TICKET_READING);
  const donor=donorGrip||{position:V(-.33,1.15,-.88),quaternion:identity};
  const handoff=handoffGrip||donor;
  const fromGrip=grip=>V(-TICKET_SIZE[0]/2+.008,TICKET_SIZE[1]/2-.018,0).applyQuaternion(grip.quaternion).add(grip.position);
  const position=home.clone(),quaternion=identity.clone();
  let held=false,owner='rail';
  if(phase==='arrival'||phase==='accept_order'){
    position.copy(fromGrip(donor));quaternion.copy(donor.quaternion);owner='customer';
    if(phase==='accept_order'){
      const progress=smooth((p-.55)/.45);
      if(p>=.55){position.copy(fromGrip(handoff)).lerp(reading,progress);position.y+=Math.sin(progress*Math.PI)*.055;quaternion.copy(handoff.quaternion).slerp(readingQ,progress);owner='chef';}
      held=p>=.08;
    }
  }else if(phase==='read_recipe'){
    const turn=smooth(p/.18)*(1-smooth((p-.90)/.10));
    position.copy(reading);quaternion.setFromEuler(new Euler(readingTilt+Math.PI*turn,0,0));held=true;owner='chef';
  }else if(phase==='clip_ticket'){
    const progress=smooth(p/.64);position.copy(reading).lerp(home,progress);position.y+=Math.sin(progress*Math.PI)*.045;quaternion.copy(readingQ).slerp(identity,progress);held=p<.78;owner=p<.64?'chef':'rail';
  }
  const edge=TICKET_SIZE[0]/2-.006;
  const grips={left:V(-edge,-.075,0).applyQuaternion(quaternion).add(position),right:V(edge,-.075,0).applyQuaternion(quaternion).add(position)};
  return{position,quaternion,grips,held,owner,visible:state.status!=='ready'&&(state.ticket.visible||['arrival','accept_order','read_recipe','clip_ticket'].includes(phase))};
}

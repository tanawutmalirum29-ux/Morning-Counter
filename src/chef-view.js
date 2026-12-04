import { Vector3 } from 'three';

/** Keep the first-person shoulders within the real two-bone arm span.
 *  This corrects small authored camera misses without stretching a sleeve or
 *  moving a held object. All inputs are chef contacts, never server poses.
 */
export function createChefReachFitter(){
  const up=new Vector3(0,1,0),offset=new Vector3(0,.28,-.10),lateral=new Vector3(),center=new Vector3(),names=['left','right'];
  const reach=.493, minimumReach=.17;
  return function fit(position,target,grips){
    for(let iteration=0;iteration<16;iteration++){
      let correction=0;
      for(const name of names){
        const grip=grips[name];if(!grip?.active)continue;
        lateral.copy(target).sub(position).cross(up);if(lateral.lengthSq()<1e-10)lateral.set(1,0,0);else lateral.normalize();
        const side=name==='left'?-1:1;
        center.copy(grip.wrist).addScaledVector(lateral,-side*.22).add(offset);
        let dy=position.y-center.y;
        if(Math.abs(dy)>reach*.96){const y=center.y+Math.sign(dy)*reach*.96;correction+=Math.abs(y-position.y);position.y=y;dy=position.y-center.y;}
        const radius=Math.sqrt(Math.max(0,reach*reach-dy*dy)),dx=position.x-center.x,dz=position.z-center.z,distance=Math.hypot(dx,dz);
        if(distance>radius){const scale=radius/distance;position.x=center.x+dx*scale;position.z=center.z+dz*scale;correction+=distance-radius;}
        // Do not let an advancing body overtake an approaching free wrist.
        // Near the shoulder the arm axis can invert in a single frame, even
        // though the fingertip path itself is continuous. Keep the shoulder
        // behind that wrist with enough room for a folded, fixed-length arm.
        const closeX=position.x-center.x,closeZ=position.z-center.z;
        if(closeX*closeX+dy*dy+closeZ*closeZ<minimumReach*minimumReach){
          const z=center.z+Math.sqrt(Math.max(0,minimumReach*minimumReach-closeX*closeX-dy*dy));
          correction+=Math.abs(z-position.z);position.z=z;
        }
      }
      if(correction<1e-6)break;
    }
    return position;
  };
}

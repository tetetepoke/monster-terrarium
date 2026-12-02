import type { Genome } from './ecosystem';

type BodyPlan = Pick<Genome,'diet'|'fins'|'legs'>;

export function animalMotif(g:BodyPlan){
  if(g.fins)return 'fish';
  if(g.legs===2)return 'bird';
  if(g.legs===6)return 'beetle';
  if(g.diet==='meat')return 'lion';
  return 'deer';
}

const scale={fish:1,bird:1,lion:1,deer:.85,beetle:.46};
const demand={fish:1,bird:1,lion:1,deer:.90,beetle:.70};

export const bodySize=(g:BodyPlan&Pick<Genome,'size'>)=>g.size*scale[animalMotif(g)];
export const bodyRadius=(g:BodyPlan&Pick<Genome,'size'>)=>bodySize(g)*.43;
export const foodDemand=(g:BodyPlan)=>demand[animalMotif(g)];

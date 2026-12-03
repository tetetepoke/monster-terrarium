import { ELDER, MATURITY, lifeOf, type Creature } from './ecosystem';

export function humanSex(id:number):'female'|'male'{
  // The world's saved individual ID gives old and new individuals a stable appearance.
  let hash=Math.imul(id+1,0x9e3779b1);
  hash=Math.imul(hash^(hash>>>16),0x85ebca6b);
  return (hash>>>30)&1?'female':'male';
}

export function humanAge(c:Pick<Creature,'age'|'genes'>){
  const fraction=c.age/lifeOf(c.genes);
  const child=Math.max(0,1-fraction/MATURITY);
  const elder=Math.max(0,Math.min(1,(fraction-(ELDER-.06))/.18));
  return {child,elder,stage:fraction<MATURITY?'child':fraction>=ELDER?'elder':'adult'} as const;
}

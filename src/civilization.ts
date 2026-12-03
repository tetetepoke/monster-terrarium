import { archetype } from './bestiary';
import type { Creature } from './ecosystem';
import type { Point } from './world';

export const MIN_HUNT_PARTY=5;
export const HERD_LIMIT=4;
export type Livestock='pig'|'chicken'|'cow';
export type Harvest='egg'|'milk';
export const livestockNames={pig:'豚',chicken:'ニワトリ',cow:'牛'} as const;
export const humanLineage=(c:Pick<Creature,'genes'>)=>(archetype(c.genes.form)?.primate??0)>=3;
export const predator=(c:Pick<Creature,'genes'>)=>c.genes.diet==='meat'||archetype(c.genes.form)?.name==='クマ';
export function livestockKind(c:Pick<Creature,'genes'>):Livestock|undefined{
  const name=archetype(c.genes.form)?.name;
  if(name==='イノシシ'||name==='ブタ')return 'pig';
  if(name==='ニワトリ')return 'chicken';
  if(name==='ウシ')return 'cow';
}

/** A party stays together at the rendezvous and while making contact with prey. */
export function inFormation(members:readonly Point[],anchor:Point,radius:number){
  return members.filter(p=>Math.hypot(p.x-anchor.x,p.z-anchor.z)<=radius).length>=MIN_HUNT_PARTY;
}

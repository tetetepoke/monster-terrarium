import type { State } from './ecosystem';
import { fields, type Settings } from './world';
export type Snapshot={version:1;seed:number;settings:Settings;born:number;saved:number;state:State};
const prefix='monsterTerrarium.';
const current=prefix+'current', previous=prefix+'previous';
const db=new Promise<IDBDatabase>((resolve,reject)=>{
  const req=indexedDB.open(prefix+'world',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('snapshots');
  req.onsuccess=()=>resolve(req.result);
  req.onerror=()=>reject(req.error);
  req.onblocked=()=>reject(new Error('IndexedDB blocked'));
});
function valid(v:unknown):v is Snapshot{
  if(!v||typeof v!=='object')return false;
  const s=v as Snapshot;
  return s.version===1&&Number.isInteger(s.seed)&&Number.isFinite(s.born)&&Number.isFinite(s.saved)&&
    !!s.settings&&Number.isInteger(s.settings.biome)&&s.settings.biome>=0&&s.settings.biome<12&&
    fields.every(([key,,min,max])=>Number.isFinite(s.settings[key])&&s.settings[key]>=min&&s.settings[key]<=max)&&
    !!s.state&&Number.isFinite(s.state.elapsed)&&Array.isArray(s.state.food)&&Array.isArray(s.state.creatures)&&
    s.state.food.every(f=>f&&[f.x,f.z,f.amount].every(Number.isFinite))&&
    s.state.creatures.every(c=>c&&[c.x,c.z,c.id,c.hunger,c.thirst,c.fatigue,c.angle,c.genes?.size,
      c.genes?.hue,c.genes?.speed,c.target?.x,c.target?.z].every(Number.isFinite)&&!!c.memory);
}
export async function load(){
  const store=(await db).transaction('snapshots').objectStore('snapshots');
  return new Promise<Snapshot|undefined>((resolve,reject)=>{
    const latest=store.get(current), fallback=store.get(previous);
    fallback.onsuccess=()=>{
      if(valid(latest.result))resolve(latest.result);
      else if(valid(fallback.result))resolve(fallback.result);
      else if(latest.result!==undefined||fallback.result!==undefined)reject(new Error('Invalid snapshots'));
      else resolve(undefined);
    };
    store.transaction.onabort=()=>reject(store.transaction.error);
  });
}
export async function save(snapshot:Snapshot, create=false){
  const copy:Snapshot=JSON.parse(JSON.stringify(snapshot));
  const tx=(await db).transaction('snapshots','readwrite');
  const store=tx.objectStore('snapshots');
  return new Promise<void>((resolve,reject)=>{
    const get=store.get(current);
    get.onsuccess=()=>{
      if(create&&get.result!==undefined){tx.abort();return;}
      if(!create&&valid(get.result)&&(get.result.seed!==copy.seed||get.result.saved>copy.saved)){
        tx.abort();return;
      }
      if(valid(get.result))store.put(get.result,previous);
      store.put(copy,current);
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??new Error('Snapshot conflict'));
  });
}

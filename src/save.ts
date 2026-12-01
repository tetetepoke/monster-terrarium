import { migrate, readable, valid, type Snapshot } from './snapshot';
export type { Snapshot } from './snapshot';
const prefix='monsterTerrarium.';
const current=prefix+'current', previous=prefix+'previous';
let opened:Promise<IDBDatabase>|undefined;
function db(){
  opened??=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(prefix+'world',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('snapshots');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new Error('IndexedDB blocked'));
  });
  return opened;
}
/**
 * 最新の保存を読み、壊れていれば直前の正常な保存を使う。
 * 版1（Phase 2）の保存は版2へ移行して返す。移行結果は次の自動保存で書き込まれ、
 * そのとき版1のデータは「直前の保存」として残る。
 */
export async function load(){
  const store=(await db()).transaction('snapshots').objectStore('snapshots');
  return new Promise<Snapshot|undefined>((resolve,reject)=>{
    const latest=store.get(current), fallback=store.get(previous);
    fallback.onsuccess=()=>{
      const chosen=readable(latest.result)?latest.result:readable(fallback.result)?fallback.result:undefined;
      const result=chosen===undefined?undefined:migrate(chosen);
      if(result)resolve(result);
      else if(latest.result!==undefined||fallback.result!==undefined)reject(new Error('Invalid snapshots'));
      else resolve(undefined);
    };
    store.transaction.onabort=()=>reject(store.transaction.error);
  });
}
export async function save(snapshot:Snapshot, create=false){
  const copy:Snapshot=JSON.parse(JSON.stringify(snapshot));
  if(!valid(copy))throw new Error('Refusing to save an invalid snapshot');
  const tx=(await db()).transaction('snapshots','readwrite');
  const store=tx.objectStore('snapshots');
  return new Promise<void>((resolve,reject)=>{
    const get=store.get(current);
    get.onsuccess=()=>{
      if(create&&get.result!==undefined){tx.abort();return;}
      if(!create&&readable(get.result)&&(get.result.seed!==copy.seed||get.result.saved>copy.saved)){
        tx.abort();return;
      }
      if(readable(get.result))store.put(get.result,previous);
      store.put(copy,current);
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??new Error('Snapshot conflict'));
  });
}

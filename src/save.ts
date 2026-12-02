import { migrate, readable, valid, type Snapshot } from './snapshot';
export type { Snapshot } from './snapshot';
const prefix='monsterTerrarium.';
const current=prefix+'current', previous=prefix+'previous', retired=prefix+'retired';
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
      const finish=(active:unknown)=>{
        if(!create&&(!readable(active)||active.seed!==copy.seed||active.born!==copy.born||active.saved>copy.saved)){
          tx.abort();return;
        }
        if(readable(get.result))store.put(get.result,previous);
        store.put(copy,current);
      };
      if(!create&&!readable(get.result)){
        const fallback=store.get(previous);
        fallback.onsuccess=()=>finish(fallback.result);
      }else finish(get.result);
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??new Error('Snapshot conflict'));
  });
}

/** Retire the active world and clear its recovery slots in one transaction. */
export async function retire(snapshot:Snapshot){
  const copy:Snapshot=JSON.parse(JSON.stringify(snapshot));
  if(!valid(copy))throw new Error('Invalid world');
  const tx=(await db()).transaction('snapshots','readwrite');
  const store=tx.objectStore('snapshots');
  return new Promise<void>((resolve,reject)=>{
    const latest=store.get(current), fallback=store.get(previous);
    fallback.onsuccess=()=>{
      const active=readable(latest.result)?latest.result:fallback.result;
      if(!readable(active)||active.seed!==copy.seed||active.born!==copy.born){
        tx.abort();return;
      }
      store.put({endedAt:Date.now(),cause:'meteor',snapshot:copy},retired);
      store.delete(current);
      store.delete(previous);
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??new Error('World changed in another tab'));
  });
}

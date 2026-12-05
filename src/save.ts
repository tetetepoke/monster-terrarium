import { migrate, readable, valid, type Snapshot } from './snapshot';
export type { Snapshot } from './snapshot';
const prefix='monsterTerrarium.';
const current=prefix+'current', previous=prefix+'previous', retired=prefix+'retired';
/**
 * 保存領域。'world' は通常モード、'master' はマスターモード（P13）専用の別データベース。
 * マスターモードは通常の世界を複製して始めるだけで、通常の保存には書き込まない。
 */
export type Space='world'|'master';
const opened=new Map<Space,Promise<IDBDatabase>>();
function db(space:Space='world'){
  if(!opened.has(space))opened.set(space,new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(prefix+space,1);
    req.onupgradeneeded=()=>req.result.createObjectStore('snapshots');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(new Error('IndexedDB blocked'));
  }));
  return opened.get(space)!;
}
/**
 * 最新の保存を読み、壊れていれば直前の正常な保存を使う。
 * 版1（Phase 2）の保存は版2へ移行して返す。移行結果は次の自動保存で書き込まれ、
 * そのとき版1のデータは「直前の保存」として残る。
 */
export async function load(space:Space='world'){
  const store=(await db(space)).transaction('snapshots').objectStore('snapshots');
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
export async function save(snapshot:Snapshot, create=false, space:Space='world'){
  const copy:Snapshot=JSON.parse(JSON.stringify(snapshot));
  if(!valid(copy))throw new Error('Refusing to save an invalid snapshot');
  const tx=(await db(space)).transaction('snapshots','readwrite');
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
export async function retire(snapshot:Snapshot, space:Space='world'){
  const copy:Snapshot=JSON.parse(JSON.stringify(snapshot));
  if(!valid(copy))throw new Error('Invalid world');
  const tx=(await db(space)).transaction('snapshots','readwrite');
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

/**
 * マスターモードを通常の世界の複製から始める（P13-01）。通常の保存は読むだけで、書き込まない。
 * マスターモードにすでに世界があれば何もしない（上書きしない）。複製した世界を返す。
 */
export async function cloneToMaster(){
  const existing=await load('master').catch(()=>undefined);
  if(existing)return existing;
  const source=await load('world');
  if(!source)return undefined;
  const copy:Snapshot=JSON.parse(JSON.stringify(source));
  await save(copy,true,'master');
  return copy;
}

/** 保存した世界（P13-08）。マスターの保存領域にだけ置く。 */
export type SavedWorld={id:string; label:string; created:number; elapsed:number; snapshot:Snapshot};
const worldKey=(id:string)=>`${prefix}saved.${id}`;
async function masterStore(mode:IDBTransactionMode){return (await db('master')).transaction('snapshots',mode).objectStore('snapshots');}
const request=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});

/** 保存した世界の一覧（新しい順）。中身（snapshot）は含めない。 */
export async function listWorlds(){
  const store=await masterStore('readonly');
  const keys=(await request(store.getAllKeys())).filter((k):k is string=>typeof k==='string'&&k.startsWith(`${prefix}saved.`));
  const list:Omit<SavedWorld,'snapshot'>[]=[];
  for(const key of keys){
    const w=await request((await masterStore('readonly')).get(key)) as SavedWorld|undefined;
    if(w&&readable(w.snapshot))list.push({id:w.id,label:w.label,created:w.created,elapsed:w.elapsed});
  }
  return list.sort((a,b)=>b.created-a.created);
}
/** 世界を名前をつけて保存する。番号は WORLD_001 から順に振る。 */
export async function saveWorld(snapshot:Snapshot,label:string){
  const copy:Snapshot=JSON.parse(JSON.stringify(snapshot));
  if(!valid(copy))throw new Error('Invalid world');
  const used=(await listWorlds()).map(w=>Number(w.id.replace('WORLD_',''))).filter(Number.isFinite);
  const id=`WORLD_${String(Math.max(0,...used)+1).padStart(3,'0')}`;
  const store=await masterStore('readwrite');
  await request(store.put({id,label:label.slice(0,60)||id,created:Date.now(),elapsed:copy.state.elapsed,snapshot:copy},worldKey(id)));
  return id;
}
export async function loadWorld(id:string){
  const w=await request((await masterStore('readonly')).get(worldKey(id))) as SavedWorld|undefined;
  return w&&readable(w.snapshot)?migrate(w.snapshot):undefined;
}
/** 保存した世界を消す（呼び出し側で確認を取る）。 */
export async function deleteWorld(id:string){await request((await masterStore('readwrite')).delete(worldKey(id)));}
/**
 * マスターモードの今の世界を差し替える（分岐の開始）。今の世界は「直前の保存」に残る。通常の保存には触れない。
 */
export async function replaceMaster(snapshot:Snapshot){
  const copy:Snapshot=JSON.parse(JSON.stringify(snapshot));
  if(!valid(copy))throw new Error('Invalid world');
  const tx=(await db('master')).transaction('snapshots','readwrite'), store=tx.objectStore('snapshots');
  return new Promise<void>((resolve,reject)=>{
    const get=store.get(current);
    get.onsuccess=()=>{if(readable(get.result))store.put(get.result,previous);store.put(copy,current);};
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??new Error('Could not replace the master world'));
  });
}

/**
 * 大規模世界の生態系タイル（Phase 2）。マスターの保存領域に、世界（誕生時刻 born）ごと・タイルごとのキーで保存する。
 * 世界の本体（current）とは別に保存し、1つのタイルが壊れていてもそのタイルだけを捨てる。
 */
const tilePrefix=(born:number)=>`${prefix}tile.${born}.`;
export async function saveTiles(born:number,tiles:Record<string,unknown>){
  const copies=Object.entries(tiles).map(([key,state])=>[key,JSON.parse(JSON.stringify(state))] as const);
  const tx=(await db('master')).transaction('snapshots','readwrite'), store=tx.objectStore('snapshots');
  return new Promise<void>((resolve,reject)=>{
    // 同じトランザクションの中で、古いタイルを消してから書き込む（途中で止まっても前の保存が残る）。
    const all=store.getAllKeys();
    all.onsuccess=()=>{
      const keep=new Set(copies.map(([key])=>tilePrefix(born)+key));
      for(const k of all.result)if(typeof k==='string'&&k.startsWith(tilePrefix(born))&&!keep.has(k))store.delete(k);
      for(const [key,state] of copies)store.put(state,tilePrefix(born)+key);
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??new Error('Could not save tiles'));
  });
}
export async function loadTiles(born:number){
  const store=await masterStore('readonly');
  const keys=(await request(store.getAllKeys())).filter((k):k is string=>typeof k==='string'&&k.startsWith(tilePrefix(born)));
  const out:Record<string,unknown>={};
  for(const k of keys){
    const v=await request((await masterStore('readonly')).get(k));
    if(v&&typeof v==='object'&&Array.isArray((v as {creatures?:unknown}).creatures))out[k.slice(tilePrefix(born).length)]=v;
  }
  return out;
}

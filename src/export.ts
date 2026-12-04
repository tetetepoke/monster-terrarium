// Roblox用エクスポート（P13-09）。描画エンジンに依存しない JSON の集まりを作る。
// 大きなデータ（地形）はチャンクごとのファイルに分け、読む側が必要な地域だけを読めるようにする。
// 仕様は docs/ROBLOX_EXPORT.md。座標・単位・モデルIDの決まりもそこに書く。
import type { Snapshot } from './snapshot';
import type { Genome, State } from './ecosystem';
import { CHUNK, CHUNK_RES, SURFACES, WATER_LEVEL, makeField, type Field, type IslandLand } from './field';
import type { Regions } from './regions';
import { temperament } from './mind';
import { archetype } from './bestiary';
import { personName } from './species';
import { yearLength } from './environment';

export const EXPORT_FORMAT='monster-terrarium-world';
export const EXPORT_VERSION=1;

/** 3Dモデルの参照ID。Roblox側でこのIDに対応するモデルを用意する。 */
export const modelId={
  creature:(g:Genome)=>{const a=archetype(g.form);return a?`mt.creature.${a.id}`:`mt.creature.motif.${g.legs}-${g.wings}-${g.fins?1:0}`;},
  tree:(kind='default')=>`mt.tree.${kind}`,
  building:(kind:string)=>`mt.building.${kind}`,
};

/** 能力（0〜1にそろえた主な数値）。 */
const abilities=(g:Genome)=>({speed:g.speed,strength:g.strength,size:g.size,intelligence:g.intelligence,cold:g.cold,heat:g.heat,aquatic:g.aquatic,immunity:g.immunity,lifespan:g.lifespan});
const personality=(g:Genome)=>{const t=temperament(g,undefined);return {...t,aggression:g.aggression,curiosity:g.curiosity,social:g.social};};
const round=(n:number,d=3)=>Math.round(n*10**d)/10**d;

export type ExportFiles=Map<string,string>;

/**
 * 世界を書き出す。island は島の地形（world.ts の terrain）、regions は外の地域個体群（なければ島だけ）。
 * worldId は保存した世界の番号（例：WORLD_003）や任意の名前。
 */
export function buildExport(snapshot:Snapshot,island:IslandLand,worldId:string,regions?:Regions,now=Date.now()):ExportFiles{
  const state:State=snapshot.state, settings=snapshot.settings;
  const field:Field=makeField(snapshot.seed,settings,island,state.master?.scale??1);
  const files:ExportFiles=new Map();
  const put=(path:string,data:unknown)=>files.set(path,JSON.stringify(data));
  // 地形チャンク：フィールドにかかるチャンクだけ。heights は (RES+1)² の高さ（m）、surface は RES² の地表番号。
  const span=Math.ceil(field.radius/CHUNK), chunks:{cx:number;cz:number;file:string}[]=[];
  for(let cz=-span;cz<span;cz++)for(let cx=-span;cx<span;cx++){
    const nx=Math.max(cx*CHUNK,Math.min(0,(cx+1)*CHUNK)), nz=Math.max(cz*CHUNK,Math.min(0,(cz+1)*CHUNK));
    if(Math.hypot(nx,nz)>=field.radius)continue;
    const c=field.chunk(cx,cz), file=`chunks/${cx}_${cz}.json`;
    put(file,{cx,cz,origin:[cx*CHUNK,cz*CHUNK],heights:Array.from(c.heights,v=>round(v,2)),surface:Array.from(c.surface)});
    chunks.push({cx,cz,file});
  }
  // 種族：島の記録・島の種族・外で生まれた種族をまとめる。
  const species=new Map<number,Record<string,unknown>>();
  const sample=(id:number)=>state.creatures.find(c=>c.species===id)?.genes;
  for(const s of state.speciesArchive??[])species.set(s.id,{id:s.id,name:s.name,born:s.born,ancestor:s.ancestor,extinct:s.extinct??null,genes:s.genes??sample(s.id)??null});
  for(const s of state.species)species.set(s.id,{...(species.get(s.id)??{}),id:s.id,name:s.name,born:s.born,ancestor:s.ancestor,extinct:s.extinct??null,tools:s.tools??null,weapons:s.weapons??null,cooking:s.cooking??null,genes:sample(s.id)??species.get(s.id)?.genes??null});
  for(const s of regions?.state.species??[])species.set(s.id,{...(species.get(s.id)??{}),id:s.id,name:s.name,born:s.born,ancestor:s.ancestor,extinct:s.extinct??null,genes:s.genes});
  put('species.json',[...species.values()].map(s=>({...s,model:s.genes?modelId.creature(s.genes as Genome):null,
    abilities:s.genes?abilities(s.genes as Genome):null,personality:s.genes?personality(s.genes as Genome):null})));
  // 島の個体（個体単位のデータ）。
  const favorites=new Map((state.favorites??[]).map(f=>[f.id,f.name]));
  put('creatures.json',state.creatures.map(c=>({id:c.id,name:favorites.get(c.id)??personName(c.id,snapshot.seed),favorite:favorites.has(c.id),species:c.species,
    position:[round(c.x,2),round(island.baseHeight(c.x,c.z),2),round(c.z,2)],angle:round(c.angle??0),age:round(c.age,1),generation:c.generation,parents:c.parents,
    home:c.home??null,genes:c.genes,abilities:abilities(c.genes),personality:personality(c.genes),model:modelId.creature(c.genes)})));
  // 外の個体群（地域ごとの統計）。
  put('populations.json',(regions?.near(0,0,1e9)??[]).map(p=>({region:[round(p.x,1),round(p.z,1)],species:p.s,count:round(p.n,2),genes:p.genes,model:modelId.creature(p.genes)})));
  put('lineage.json',state.lineage??{});
  // 建物・集落・文明。
  const towns=state.settlements??[];
  put('settlements.json',towns.map(t=>({...t,model:modelId.building(t.abandoned!==undefined?'ruin':(t as {castle?:unknown}).castle?'castle':'settlement')})));
  put('buildings.json',[...state.nests.map(n=>({...n,kind:'nest',model:modelId.building(`house.${n.paid??n.level??1}`)})),
    ...(state.caves??[]).map(c=>({...c,kind:'cave',model:modelId.building('cave')}))]);
  put('civilization.json',state.species.filter(s=>s.tools!==undefined||s.weapons!==undefined||s.cooking!==undefined)
    .map(s=>({species:s.id,name:s.name,tools:s.tools??null,weapons:s.weapons??null,cooking:s.cooking??null,settlements:towns.filter(t=>t.species===s.id&&t.abandoned===undefined).length})));
  // 植生：島の木と草花（個別）。外の植生は地形チャンクの地表（forest など）で表す。
  put('vegetation.json',{trees:(state.trees??[]).map(t=>({x:round(t.x,2),z:round(t.z,2),height:round(t.height,2),growth:round(t.growth??1),model:modelId.tree()})),
    plants:state.food.map(f=>({x:round(f.x,2),z:round(f.z,2),amount:round(f.amount)}))});
  put('history.json',{chronicle:state.chronicle??[],log:state.history.log,graph:state.master?.history??[],births:state.history.births,deaths:state.history.deaths,generation:state.history.generation});
  put('manifest.json',{
    format:EXPORT_FORMAT,version:EXPORT_VERSION,worldId,exportedAt:new Date(now).toISOString(),
    seed:snapshot.seed,settings,elapsed:state.elapsed,yearSeconds:yearLength(settings),years:round(state.elapsed/yearLength(settings),4),
    units:{length:'meter',height:'meter',time:'simulation-second'},
    coordinates:{up:'+y',origin:'island center',note:'x and z are horizontal meters; the same right-handed y-up axes as three.js'},
    field:{radius:round(field.radius,2),scale:field.scale,waterLevel:WATER_LEVEL,island:{radius:round(island.half,2),base:round(island.base,2)}},
    chunk:{size:CHUNK,resolution:CHUNK_RES,heightSamples:(CHUNK_RES+1)**2,surfaceCells:CHUNK_RES**2,count:chunks.length,index:chunks},
    surfaces:SURFACES,
    environment:{temperature:settings.temperature,humidity:settings.humidity,water:settings.water,plants:settings.plants,relief:settings.relief,gravity:settings.gravity,oxygen:settings.oxygen,day:settings.day,seasons:settings.seasons},
    counts:{creatures:state.creatures.length,outer:regions?.totals().creatures??0,species:species.size,settlements:towns.length,buildings:state.nests.length},
    files:['manifest.json','species.json','creatures.json','populations.json','lineage.json','settlements.json','buildings.json','civilization.json','vegetation.json','history.json','chunks/<cx>_<cz>.json']
  });
  return files;
}

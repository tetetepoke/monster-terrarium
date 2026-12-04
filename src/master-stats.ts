// マスターモードの管理画面の数値（P13-07）。描画に依存しない純粋な集計。
import { capacity, populationLimit, type State } from './ecosystem';
import type { Regions } from './regions';
import { worldAge, yearLength } from './environment';
import type { Settings } from './world';

export type WorldStats={
  years:number; days:number; island:number; outer:number; total:number; species:number;
  births:number; deaths:number; extinct:number; newSpecies:number; generation:number;
  limit:number; carryingCapacity:number;
  plants:number; trees:number; civilizations:number; regions:number;
};
/** グラフ用の履歴の1点（シミュレーション秒 t の時点）。 */
export type HistoryPoint={t:number; total:number; species:number; civ:number};
/** 履歴に残す最大の点数。超えたら古い側を間引く。 */
export const HISTORY_MAX=400;

export function worldStats(state:State,settings:Settings,regions?:Regions):WorldStats{
  const age=worldAge(settings,state.elapsed);
  const outer=regions?.totals();
  const alive=new Set<number>();
  for(const c of state.creatures)alive.add(c.species);
  for(const id of outer?.bySpecies.keys()??[])alive.add(id);
  const archive=state.speciesArchive??[];
  // 絶滅：どこにも生きていない記録済みの種族。新種：祖先のいる種族（分岐で生まれた）。
  const known=new Map<number,{ancestor:number|null}>();
  for(const s of archive)known.set(s.id,s);
  for(const s of state.species)known.set(s.id,s);
  for(const s of regions?.state.species??[])known.set(s.id,s);
  let extinct=0, fresh=0;
  for(const [id,s] of known){if(!alive.has(id))extinct++;if(s.ancestor!==null&&s.ancestor!==undefined)fresh++;}
  const towns=(state.settlements??[]).filter(t=>t.abandoned===undefined).length;
  return {
    years:state.elapsed/yearLength(settings), days:age.days,
    island:state.creatures.length, outer:outer?.creatures??0, total:state.creatures.length+(outer?.creatures??0),
    limit:populationLimit(state)+(regions?.capacity()??0), carryingCapacity:capacity(state,settings)+(regions?.carryingCapacity()??0),
    species:alive.size, births:Math.round(state.history.births+(regions?.state.stats.births??0)),
    deaths:Math.round(state.history.deaths+(regions?.state.stats.deaths??0)), extinct, newSpecies:fresh,
    generation:state.history.generation, plants:state.food.length+(outer?.plants??0), trees:state.trees?.length??0,
    civilizations:towns, regions:outer?.regions??0
  };
}

/** 履歴に1点を加える。HISTORY_MAX を超えたら1つおきに間引いて、全期間の形を保つ。 */
export function addHistory(history:HistoryPoint[],point:HistoryPoint){
  if(history.length&&point.t<=history[history.length-1].t)return history;
  history.push(point);
  if(history.length>HISTORY_MAX){const kept=history.filter((_,i)=>i%2===0||i===history.length-1);history.splice(0,history.length,...kept);}
  return history;
}
export const validHistory=(h:unknown):h is HistoryPoint[]=>Array.isArray(h)&&h.length<=HISTORY_MAX+1&&
  h.every(p=>p&&[p.t,p.total,p.species,p.civ].every(Number.isFinite));

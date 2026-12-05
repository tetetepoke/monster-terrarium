// 大規模世界（Phase 2）：フィールド全体を生態系タイルに分け、各タイルで島と同じ ecosystem() を動かす。
// 生命のルールは島と同じ。個体はタイルの縁で隣のタイル（または島）へ、ID・遺伝子・記憶・家族を保ったまま移る。
// 見ているタイルは細かい刻み、見ていないタイルは留守の早送りと同じ刻みで順番に進める（描画は止める）。
// 描画エンジンに依存しない。
import { ecosystem, isAdult, lifeOf, populationLimit, type Creature, type Genome, type State } from './ecosystem';
import { CATCHUP_DT } from './catchup';
import type { Field } from './field';
import type { Settings, Point } from './world';
import { TILE, asTerrain, tileCenter, tileKey, tileLand, tileOf, type TileLand } from './tile-land';
import type { RegionState } from './regions';
import { genesOf } from './regions';

/** 見ているタイルの刻み（島と同じ）と、見ていないタイルの刻み（留守の早送りと同じ）。 */
export const OBSERVED_DT=.075, BACKGROUND_DT=CATCHUP_DT;
/** タイルの縁から何m以内の個体が隣へ移る候補になるか。 */
export const EDGE_ZONE=2;
/** 個体の番号：タイルごとに別の番号帯を使い、世界全体で重ならないようにする。 */
export const tileIdBase=(ix:number,iz:number)=>(((ix+2000)*4001+(iz+2000))+1)*1_000_000;

type Sim=ReturnType<typeof ecosystem>;
export type Tile={ix:number; iz:number; key:string; land:TileLand; sim:Sim; checkAt:number};
/** 島の生態系（メインエリア）。 */
export type Island={state:State; walkable(x:number,z:number,r?:number):boolean; swimmable(x:number,z:number):boolean; inIsland(x:number,z:number):boolean; edgeAt(angle:number):number};

/** 個体がその地点にいられるか（泳ぐ型は水でもよい）。 */
const fits=(land:{walkable(x:number,z:number,r?:number):boolean;swimmable(x:number,z:number):boolean},c:Creature,x:number,z:number)=>land.walkable(x,z)||(!!c.genes.fins&&land.swimmable(x,z));
const randomOf=(seed:number)=>{let s=seed>>>0||1;return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};};

/** 個体の局所座標を (dx,dz) だけずらし、タイル固有の参照（巣・囲い・木・経路）を外す。記憶の地点も一緒にずらす。 */
function relocate(c:Creature,dx:number,dz:number){
  c.x+=dx;c.z+=dz;
  const shift=(p:unknown)=>{if(p&&typeof p==='object'&&Number.isFinite((p as Point).x)&&Number.isFinite((p as Point).z)){(p as Point).x+=dx;(p as Point).z+=dz;}};
  for(const v of Object.values(c.memory??{})){if(Array.isArray(v))v.forEach(shift);else shift(v);}
  c.target={x:c.x,z:c.z};c.rethink=0;
  delete c.home;delete c.pen;delete c.perch;delete c.path;delete c.stuck;delete c.best;delete c.visit;delete c.provisions;delete c.movingNest;delete c.plantTarget;
}

export function makeWorldTiles(seed:number,settings:Settings,field:Field,island:Island,saved?:Record<string,State>){
  const tileSettings:Settings={...settings,disasters:0};
  const tiles=new Map<string,Tile>();
  const archive=island.state.speciesArchive??=[];
  const stats={moves:0,created:0,fromRegions:0};
  const random=randomOf(seed^0x51ed270b);

  function makeState(ix:number,iz:number,land:TileLand):State{
    const food=land.features.filter(f=>(f.type==='flower'||f.type==='grass')&&land.walkable(f.x,f.z)).filter(()=>random()<settings.food/100).map(({x,z})=>({x,z,amount:.6+random()*.4}));
    return {elapsed:island.state.elapsed,food,creatures:[],nextId:tileIdBase(ix,iz),history:{births:0,deaths:0,generation:island.state.history.generation,log:[]},
      species:[],nests:[],nextNest:0,speciesArchive:archive,tile:{ix,iz}} as State;
  }
  /** タイルを用意する（なければ作る）。陸も水もほとんどない区画は作らない。 */
  function tileAt(ix:number,iz:number,create=true):Tile|undefined{
    const key=tileKey(ix,iz);
    let t=tiles.get(key);
    if(t||!create)return t;
    const c=tileCenter(ix,iz);
    if(Math.hypot(Math.max(Math.abs(c.x)-TILE/2,0),Math.max(Math.abs(c.z)-TILE/2,0))>=field.radius)return undefined;
    const land=tileLand(field,tileSettings,ix,iz);
    if(land.landArea()<20&&!land.features.some(f=>f.type==='reed'))return undefined;
    const prior=saved?.[key];
    const state=prior&&prior.tile?.ix===ix&&prior.tile?.iz===iz&&Array.isArray(prior.creatures)?{...prior,speciesArchive:archive}:makeState(ix,iz,land);
    const sim=ecosystem(seed^(ix*73856093)^(iz*19349663),asTerrain(land),tileSettings,state);
    t={ix,iz,key,land,sim,checkAt:sim.state.elapsed};
    tiles.set(key,t);stats.created++;
    return t;
  }
  for(const key of Object.keys(saved??{})){const [ix,iz]=key.split(',').map(Number);if(Number.isFinite(ix)&&Number.isFinite(iz))tileAt(ix,iz);}

  /** 移る先の州の種族一覧に、その種族を加える（島の記録や元のタイルから写す）。 */
  function knowSpecies(to:State,from:State,id:number){
    if(to.species.some(s=>s.id===id&&s.extinct===undefined))return;
    const old=to.species.find(s=>s.id===id);
    if(old){old.extinct=undefined;return;}
    const rec=from.species.find(s=>s.id===id)??island.state.species.find(s=>s.id===id)??archive.find(s=>s.id===id);
    if(rec)to.species.push({id,key:rec.key,name:rec.name,born:rec.born,ancestor:rec.ancestor,peak:1,tools:(rec as {tools?:number}).tools,weapons:(rec as {weapons?:number}).weapons,cooking:(rec as {cooking?:number}).cooking});
  }
  /** 個体を別の生態系へ移す（ワールド座標で同じ場所）。 */
  function transfer(c:Creature,from:{state:State;origin:Point},to:{state:State;origin:Point}){
    const i=from.state.creatures.indexOf(c);
    if(i<0)return false;
    from.state.creatures.splice(i,1);
    relocate(c,from.origin.x-to.origin.x,from.origin.z-to.origin.z);
    knowSpecies(to.state,from.state,c.species);
    to.state.creatures.push(c);stats.moves++;
    return true;
  }
  const islandSide={get state(){return island.state;},origin:{x:0,z:0}};
  /** 縁にいる個体が隣へ移るか（2秒ごと）：空腹・探索・逃走・混み合いほど移りやすい。 */
  function leaveChance(c:Creature,crowded:boolean){
    return .03+(c.hunger>.6?.2:0)+(c.action==='explore'?.12:0)+(c.action==='flee'?.4:0)+(crowded?.2:0);
  }
  /** タイル t の縁の個体を、隣のタイルや島へ移す。 */
  function edgeMoves(t:Tile){
    const st=t.sim.state, half=TILE/2, crowded=st.creatures.length>=populationLimit(st)*.9;
    for(const c of [...st.creatures]){
      if(c.flying||c.perch!==undefined||!isAdult(c)&&c.parents.some(p=>st.creatures.some(o=>o.id===p)))continue;
      const nearX=Math.abs(c.x)>half-EDGE_ZONE, nearZ=Math.abs(c.z)>half-EDGE_ZONE;
      const wx=c.x+t.land.origin.x, wz=c.z+t.land.origin.z;
      // 島のすぐそばにいる個体は、島へ渡ることもある。
      // 島が空いているときだけ、島のすぐそばの個体は島へ渡ることもある。
      const islandRoom=island.state.creatures.length<populationLimit(island.state)*.8;
      const nearIsland=islandRoom&&(island.inIsland(wx+Math.sign(wx)*2,wz+Math.sign(wz)*2)||island.inIsland(wx*.97,wz*.97));
      if(!nearX&&!nearZ&&!nearIsland)continue;
      if(random()>=leaveChance(c,crowded))continue;
      const out=nearIsland?{x:wx*.95,z:wz*.95}:{x:wx+(nearX?Math.sign(c.x)*EDGE_ZONE*1.2:0),z:wz+(nearZ?Math.sign(c.z)*EDGE_ZONE*1.2:0)};
      if(island.inIsland(out.x,out.z)){
        if(fits(island,c,out.x,out.z))transfer(c,{state:st,origin:t.land.origin},islandSide)&&Object.assign(c,{x:out.x,z:out.z,target:{x:out.x,z:out.z}});
        continue;
      }
      const {ix,iz}=tileOf(out.x,out.z), next=tileAt(ix,iz);
      if(!next||next===t)continue;
      const lx=out.x-next.land.origin.x, lz=out.z-next.land.origin.z;
      if(!fits(next.land,c,lx,lz))continue;
      if(transfer(c,{state:st,origin:t.land.origin},{state:next.sim.state,origin:next.land.origin}))Object.assign(c,{x:lx,z:lz,target:{x:lx,z:lz}});
    }
  }
  /** 島の外側で、方角 a に沿って最初に立てる地点（縁の先が水辺でも、陸が続く所まで探す）。 */
  function landingOutside(c:Creature,a:number,edge:number){
    for(let r=edge+1;r<=edge+14;r+=1){
      const x=Math.cos(a)*r, z=Math.sin(a)*r, {ix,iz}=tileOf(x,z), next=tileAt(ix,iz);
      if(!next)continue;
      const lx=x-next.land.origin.x, lz=z-next.land.origin.z;
      if(fits(next.land,c,lx,lz))return {next,lx,lz};
    }
  }
  /**
   * 島の縁の個体を、外のタイルへ移す（島の生態系は変えずに、縁で受け渡すだけ）。
   * 島が混み合っているときは、近くの同じ種族の成体と一緒に群れで出ていく（外で繁殖できるように）。
   */
  function islandMoves(){
    const st=island.state, crowded=st.creatures.length>=populationLimit(st)*.9;
    const kept=new Set((st.favorites??[]).map(f=>f.id));
    const free=(c:Creature)=>!kept.has(c.id)&&c.home===undefined&&!c.flying&&c.perch===undefined&&isAdult(c);
    for(const c of [...st.creatures]){
      if(!free(c)||!st.creatures.includes(c))continue;
      const a=Math.atan2(c.z,c.x), d=Math.hypot(c.x,c.z), edge=island.edgeAt(a);
      if(d<edge-(crowded?8:3))continue;
      if(random()>=leaveChance(c,crowded))continue;
      const spot=landingOutside(c,a,edge);
      if(!spot)continue;
      const group=crowded?[c,...st.creatures.filter(o=>o!==c&&free(o)&&o.species===c.species&&Math.hypot(o.x-c.x,o.z-c.z)<8).slice(0,3)]:[c];
      for(const m of group){
        if(transfer(m,islandSide,{state:spot.next.sim.state,origin:spot.next.land.origin})){
          const jx=spot.lx+(random()-.5)*1.5, jz=spot.lz+(random()-.5)*1.5, ok=fits(spot.next.land,m,jx,jz);
          Object.assign(m,{x:ok?jx:spot.lx,z:ok?jz:spot.lz});m.target={x:m.x,z:m.z};
        }
      }
    }
  }
  let islandCheck=island.state.elapsed, work=0;
  const self={
    tiles,stats,
    tileAt,
    /**
     * 島の時刻 until まで各タイルを進める。見ているタイル（observed）は細かい刻み、それ以外は粗い刻み。
     * budget（ミリ秒）を超えたら途中でやめ、次の呼び出しで遅れているタイルから続ける。
     */
    advance(until:number,daylight:number,budget=8,observed?:Set<string>){
      const start=performance.now();
      if(until-islandCheck>=2){islandCheck=until;islandMoves();}
      const order=[...tiles.values()].sort((a,b)=>a.sim.state.elapsed-b.sim.state.elapsed);
      for(const t of order){
        const dt=observed?.has(t.key)?OBSERVED_DT:BACKGROUND_DT;
        while(t.sim.state.elapsed+dt<=until&&performance.now()-start<budget){
          t.sim.step(dt,daylight);work++;
          if(t.sim.state.elapsed-t.checkAt>=2){t.checkAt=t.sim.state.elapsed;edgeMoves(t);}
        }
        if(performance.now()-start>=budget)break;
      }
      // 空になり、しばらく誰も来ないタイルは片づける（地形はいつでも作り直せる）。
      for(const [key,t] of tiles)if(!t.sim.state.creatures.length&&!(t.sim.state.eggs?.length)&&until-t.checkAt>600)tiles.delete(key);
    },
    /** 一番遅れているタイルの時刻（実際の進み具合）。 */
    slowest(){let m=Infinity;for(const t of tiles.values())m=Math.min(m,t.sim.state.elapsed);return Number.isFinite(m)?m:island.state.elapsed;},
    /** 世界全体の個体数と、生きている種族。 */
    census(){
      let creatures=0;const alive=new Set<number>();
      for(const t of tiles.values()){creatures+=t.sim.state.creatures.length;for(const c of t.sim.state.creatures)alive.add(c.species);for(const e of t.sim.state.eggs??[])alive.add(e.species);}
      for(const c of island.state.creatures)alive.add(c.species);
      // 島で絶えても外で生きている種族は、記録の上では絶滅にしない。
      for(const rec of archive)if(alive.has(rec.id))rec.extinct=undefined;
      return {creatures,species:alive,tiles:tiles.size};
    },
    /**
     * 統計の地域個体群（regions.ts）から、数と遺伝子を個体として各タイルに渡す（移行用、1回だけ）。
     * 1体未満の端数は確率で1体にする。タイルの住める数を超える分は渡さない。
     */
    adoptRegions(regions:RegionState){
      const rng=randomOf(seed^0x2545f491);
      for(const cell of regions.cells){
        const [rx,rz]=cell.k.split(',').map(Number);
        for(const p of cell.pops){
          const sp=regions.species.find(s=>s.id===p.s);
          if(!sp)continue;
          const count=Math.floor(p.n)+(rng()<p.n%1?1:0);
          for(let k=0;k<count;k++){
            const x=(rx+rng())*64, z=(rz+rng())*64, {ix,iz}=tileOf(x,z), t=tileAt(ix,iz);
            if(!t)continue;
            const st=t.sim.state;
            if(st.creatures.length>=populationLimit(st))continue;
            const genes:Genome={...genesOf(sp.genes,p.g)};
            const lx=x-t.land.origin.x, lz=z-t.land.origin.z;
            const water=genes.fins&&genes.aquatic>.6;
            if(water?!t.land.swimmable(lx,lz):!t.land.walkable(lx,lz))continue;
            if(!st.species.some(s=>s.id===sp.id)&&!archive.some(r=>r.id===sp.id))archive.push({id:sp.id,key:'',name:sp.name,born:sp.born,ancestor:sp.ancestor,peak:1,genes:sp.genes} as never);
            knowSpecies(st,st,sp.id);
            if(!st.species.some(s=>s.id===sp.id))st.species.push({id:sp.id,key:'',name:sp.name,born:sp.born,ancestor:sp.ancestor,peak:1});
            st.creatures.push({x:lx,z:lz,id:st.nextId++,genes,hunger:.4,thirst:.3,fatigue:.3,age:lifeOf(genes)*(.15+rng()*.5),health:1,stress:0,alert:0,loneliness:0,
              temperature:settings.temperature,fertility:0,action:'explore',angle:rng()*6.28,moving:false,memory:{},nocturnal:rng()<.2,target:{x:lx,z:lz},rethink:0,
              generation:island.state.history.generation,parents:[],offspring:0,cooldown:20,species:sp.id} as Creature);
            stats.fromRegions++;
          }
        }
      }
    },
    /** カメラの近く（ワールド座標 (x,z) から range 内）の個体を、ワールド座標つきで返す（描画用）。 */
    near(x:number,z:number,range:number){
      const out:{creature:Creature;x:number;z:number;key:string}[]=[];
      for(const t of tiles.values()){
        const o=t.land.origin;
        if(Math.abs(o.x-x)>range+TILE||Math.abs(o.z-z)>range+TILE)continue;
        for(const c of t.sim.state.creatures){const wx=c.x+o.x, wz=c.z+o.z;if(Math.hypot(wx-x,wz-z)<=range)out.push({creature:c,x:wx,z:wz,key:t.key});}
      }
      return out;
    },
    /** 管理画面・統計用の集計（地域個体群と同じ形の一部）。 */
    view(){
      const sum=(f:(st:State)=>number)=>{let n=0;for(const t of tiles.values())n+=f(t.sim.state);return n;};
      return {
        totals(){const c=self.census();const bySpecies=new Map<number,number>();for(const t of tiles.values())for(const cr of t.sim.state.creatures)bySpecies.set(cr.species,(bySpecies.get(cr.species)??0)+1);return {creatures:c.creatures,plants:sum(st=>st.food.length),regions:c.tiles,bySpecies};},
        get state(){return {t:self.slowest(),density:1,cells:[],species:[],stats:{births:sum(st=>st.history.births),deaths:sum(st=>st.history.deaths),speciations:0,extinctions:0,emigrants:stats.moves,immigrants:0}};},
        capacity:()=>sum(st=>populationLimit(st)),
        carryingCapacity:()=>sum(st=>populationLimit(st)),
        density:()=>[...tiles.values()].map(t=>({x:t.land.origin.x,z:t.land.origin.z,n:t.sim.state.creatures.length})),
        near:()=>[],
        rejected:undefined,
        setDensity:(_v:number)=>{},
        takeWork:()=>{const w=work;work=0;return w;}
      };
    },
    /** 保存用：タイルごとの状態（種族の記録は島と共有なので外す）。 */
    snapshot(){const out:Record<string,State>={};for(const [key,t] of tiles){const {speciesArchive:_,...rest}=t.sim.state;out[key]=rest as State;}return out;}
  };
  return self;
}
export type WorldTiles=ReturnType<typeof makeWorldTiles>;

// マスターモードの地域個体群（P13-03／P13-04）。描画エンジンに依存しない純粋なシミュレーション。
// 元の島は個体単位の詳しい生態系（LOD 0/1）で動き、その外のフィールドは64m四方の地域ごとに
// 個体群（種族・数・遺伝子の平均）として動く（LOD 3）。地域でも誕生・死亡・捕食・移動・適応・突然変異・
// 種の分岐・絶滅が続き、島の縁では個体が出入りする（数と遺伝子は出入りの前後で保たれる）。
import type { Genome } from './ecosystem';
import { lifeOf } from './ecosystem';
import { geneticDistance, mutationChance, numericGenes } from './genetics';
import { foodDemand, waterOnly } from './animal-shape';
import { SPECIATION, speciesName } from './species';
import { random, type Settings } from './world';
import type { Field, Surface } from './field';

/** 地域の一辺（m）。 */
export const REGION=64;
/** 陸地の面積あたりの住める数（m²に1体）。島の上限と同じ基準。 */
export const REGION_AREA_PER_CREATURE=40;
/** 1回の計算で進める最大の時間（秒）。大きな時間は分けて進め、倍速でも結果が変わりにくいようにする。 */
export const REGION_STEP=5;
/** 高速シミュレーション（P13-05）で使う最大の時間刻み（秒）。1体あたりの変化率は小さいため、この刻みでも結果はほぼ変わらない。 */
export const REGION_STEP_MAX=30;
/** 同じ種族から新しい種族が分かれる最短の間隔（秒）。 */
export const SPLIT_GAP=1800;
/** 収容上限の倍率の範囲（P13-04）。1で島と同じ密度。広いフィールドで少ない数も選べるよう下限は小さい。 */
export const DENSITY_MIN=.005, DENSITY_MAX=100;

const KEYS=Object.keys(numericGenes) as (keyof typeof numericGenes)[];
/** 個体群：種族、数（小数もとる）、数値遺伝子の平均（KEYS の順、0〜1に正規化）。 */
export type Pop={s:number; n:number; g:number[]};
export type Cell={k:string; plants:number; pops:Pop[]};
/** 地域で生まれた種族、または島から渡ってきた種族。genes は種族の基準になる遺伝子。 */
export type RegionSpecies={id:number; name:string; born:number; ancestor:number|null; genes:Genome; extinct?:number};
export type RegionStats={births:number; deaths:number; speciations:number; extinctions:number; emigrants:number; immigrants:number};
export type RegionState={v:1; t:number; density:number; cells:Cell[]; species:RegionSpecies[]; stats:RegionStats};

const norm=(g:Genome)=>KEYS.map(k=>{const [lo,hi]=numericGenes[k];return Math.round(Math.min(1,Math.max(0,((g[k]??(lo+hi)/2)-lo)/(hi-lo)))*1000)/1000;});
/** 個体群の平均から、種族の基準の遺伝子に数値遺伝子を重ねた遺伝子を作る。 */
export function genesOf(base:Genome,g:number[]):Genome{
  const out={...base};
  KEYS.forEach((k,i)=>{const [lo,hi]=numericGenes[k];(out as Record<string,unknown>)[k]=lo+(g[i]??.5)*(hi-lo);});
  return out;
}

export function validRegions(r:unknown):r is RegionState{
  if(!r||typeof r!=='object')return false;
  const v=r as RegionState;
  return v.v===1&&Number.isFinite(v.t)&&Number.isFinite(v.density)&&Array.isArray(v.cells)&&Array.isArray(v.species)&&!!v.stats&&
    v.cells.every(c=>c&&typeof c.k==='string'&&Number.isFinite(c.plants)&&Array.isArray(c.pops)&&c.pops.every(p=>p&&Number.isFinite(p.s)&&Number.isFinite(p.n)&&p.n>=0&&Array.isArray(p.g)&&p.g.length===KEYS.length&&p.g.every(Number.isFinite)))&&
    v.species.every(s=>s&&Number.isFinite(s.id)&&typeof s.name==='string'&&s.genes&&typeof s.genes==='object');
}

/** 島の生態系とのやりとり（ecosystem() の戻り値の一部）。 */
export type IslandLink={
  state:{elapsed:number; creatures:{species:number; genes:Genome}[]; species:{id:number;name:string;born:number;ancestor:number|null;extinct?:number}[]};
  emigrate(avoid?:number,accept?:(genes:Genome,x:number,z:number)=>boolean, exploring?:boolean):{genes:Genome;species:number;x:number;z:number}[];
  admit(genes:Genome,species:{id:number;name:string;born:number;ancestor:number|null},near:{x:number;z:number}):number|undefined;
  registerSpecies(sp:{id:number;name:string;born:number;ancestor:number|null},genes:Genome):void;
  nextSpeciesId():number;
};

type RegionField=Pick<Field,'radius'|'inField'|'surfaceAt'>&{regionBounds?:{minX:number;maxX:number;minZ:number;maxZ:number};neighbor?:(rx:number,rz:number,dx:number,dz:number)=>string};

type Info={rx:number; rz:number; x:number; z:number; land:number; water:number; island:number; border:boolean; cold:number; heat:number; wet:number; fertility:number};

/**
 * 地域個体群を用意する。保存がなければ、島からの移住まで外の個体群は空。
 */
export function makeRegions(seed:number,settings:Settings,field:RegionField,saved?:RegionState,density=1){
  const rng=random(seed^0x2c1b3c6d^Math.floor(saved?.t??0));
  const span=Math.ceil(field.radius/REGION);
  const bounds=field.regionBounds??{minX:-span,maxX:span,minZ:-span,maxZ:span};
  const neighbors=[[1,0],[-1,0],[0,1],[0,-1]];
  const adjacentKey=(rx:number,rz:number,dx:number,dz:number)=>field.neighbor?.(rx,rz,dx,dz)??`${rx+dx},${rz+dz}`;
  // 地域ごとの地表の割合（8×8点で調べる）。
  const info=new Map<string,Info>();
  for(let rz=bounds.minZ;rz<bounds.maxZ;rz++)for(let rx=bounds.minX;rx<bounds.maxX;rx++){
    const x=(rx+.5)*REGION, z=(rz+.5)*REGION;
    if(!field.regionBounds&&Math.hypot(x,z)>field.radius+REGION)continue;
    let land=0, water=0, island=0, cold=0, heat=0, wet=0, fertility=0, n=0;
    for(let j=0;j<8;j++)for(let i=0;i<8;i++){
      const px=rx*REGION+(i+.5)*REGION/8, pz=rz*REGION+(j+.5)*REGION/8;
      n++;
      if(!field.inField(px,pz))continue;
      const s:Surface=field.surfaceAt(px,pz);
      if(s==='island'){island++;continue;}
      if(s==='lake'||s==='sea'||s==='river'){water++;continue;}
      land++;
      fertility+=s==='forest'?1.4:s==='grass'?1:s==='swamp'?1.1:.35;
      if(s==='snow')cold++;
      if(s==='desert')heat++;
      if(s==='swamp'||s==='beach')wet++;
    }
    if(land+water+island===0)continue;
    info.set(`${rx},${rz}`,{rx,rz,x,z,land:land/n,water:water/n,island:island/n,border:false,cold:land?cold/land:0,heat:land?heat/land:0,wet:land?wet/land:0,fertility:land?fertility/land:0});
  }
  // 島に大きくかかる地域は島の生態系に任せ、その隣を「縁の地域」とする（島との出入り口）。
  for(const c of info.values())if(c.island<.5){
    if(c.island>0){c.border=true;continue;}
    for(const [dx,dz] of neighbors){const o=info.get(adjacentKey(c.rx,c.rz,dx,dz));if(o&&o.island>0){c.border=true;break;}}
  }
  const live=(c:Info)=>c.island<.5;
  const state:RegionState=saved&&validRegions(saved)?saved:{v:1,t:0,density,cells:[],species:[],stats:{births:0,deaths:0,speciations:0,extinctions:0,emigrants:0,immigrants:0}};
  state.density=Math.min(DENSITY_MAX,Math.max(DENSITY_MIN,Number.isFinite(state.density)?state.density:density));
  const cells=new Map<string,Cell>();
  const dormant:Cell[]=[];
  for(const c of state.cells){const i=info.get(c.k);if(i&&live(i))cells.set(c.k,c);else dormant.push(c);}
  const cellOf=(k:string)=>{let c=cells.get(k);if(!c){c={k,plants:plantCap(info.get(k)!)*.7,pops:[]};cells.set(k,c);}return c;};
  /** 地域の植物の上限（陸地の割合に比例）と、住める数の上限。 */
  const habitat=(i:Info,water:boolean)=>(water?i.water:i.land)*REGION**2/REGION_AREA_PER_CREATURE;
  const plantCap=(i:Info)=>habitat(i,false)*1.2*(.5+settings.plants/100)*Math.max(.1,state.density)*i.fertility*settings.food/72;
  const algaeCap=(i:Info)=>habitat(i,true)*.8*Math.max(.1,state.density);
  // 低い世界上限でも、空いた地域に繁殖可能な群れが定着できる。
  const capOf=(i:Info,water:boolean)=>{
    const area=habitat(i,water);
    return Math.max(Math.min(area,8),area*state.density);
  };
  // 種族の基準の遺伝子（島の種族は島の記録から）。
  const speciesById=new Map<number,RegionSpecies>();
  for(const s of state.species)speciesById.set(s.id,s);
  function speciesFor(id:number,island:IslandLink,sample?:Genome){
    let s=speciesById.get(id);
    if(!s){
      const sp=island.state.species.find(o=>o.id===id), genes=sample??island.state.creatures.find(c=>c.species===id)?.genes;
      if(!sp||!genes)return undefined;
      s={id,name:sp.name,born:sp.born,ancestor:sp.ancestor,genes:{...genes}};
      state.species.push(s);speciesById.set(id,s);
    }
    return s;
  }
  function add(cell:Cell,species:number,g:number[],n:number){
    const same=cell.pops.find(p=>p.s===species);
    if(same){const total=same.n+n;if(total>0)same.g=same.g.map((v,i)=>(v*same.n+g[i]*n)/total);same.n=total;}
    else cell.pops.push({s:species,n,g:[...g]});
  }
  const adjacent=new Map<Info,Info[]>();
  for(const i of info.values())adjacent.set(i,neighbors.map(([dx,dz])=>info.get(adjacentKey(i.rx,i.rz,dx,dz))).filter((o):o is Info=>!!o&&live(o)));
  const borders=[...info.values()].filter(i=>live(i)&&i.border);
  // 長い距離を移動する群れは、孤立した陸や水域にも新しい縄張りを作れる。
  const dispersal=[...info.values()].filter(live);
  const distantLand=field.neighbor?dispersal.filter(i=>i.land>.3):[];
  const distantWater=field.neighbor?dispersal.filter(i=>i.water>.3):[];
  const capacityBase=[...info.values()].filter(live).reduce((sum,i)=>sum+(i.land+i.water)*REGION**2/REGION_AREA_PER_CREATURE,0);
  const foodBase=[...info.values()].filter(live).reduce((sum,i)=>sum+habitat(i,false)*Math.min(1,i.fertility*settings.food/72)+habitat(i,true)*Math.min(1,settings.food/72),0);
  const rejected={mate:0,food:0,space:0};
  let transfers:{target:Info;pop:Pop;moving:number}[]=[];
  let globalRoom=0;
  const mutation=mutationChance(settings.mutation)*.04;
  const lastSplit=new Map<number,number>();
  /** 地域の環境に合う方向（寒さ・暑さ・水への強さ）。 */
  const optimum=(i:Info)=>({cold:Math.min(1,i.cold*1.2+(settings.temperature<5?.5:0)),heat:Math.min(1,i.heat*1.2+(settings.temperature>30?.5:0)),aquatic:Math.min(1,i.wet+i.water*.5)});
  const iCold=KEYS.indexOf('cold'), iHeat=KEYS.indexOf('heat'), iAqua=KEYS.indexOf('aquatic');
  /** 1つの地域を dt 秒進める。 */
  function stepCell(i:Info,cell:Cell,dt:number,island:IslandLink){
    const pc=plantCap(i), ac=algaeCap(i);
    // 植物：ロジスティック成長の厳密解で進める（時間刻みが大きくても同じ結果に近づく）。
    const K=Math.max(.01,pc), p0=Math.max(.01,Math.min(K,cell.plants));
    cell.plants=K/(1+(K/p0-1)*Math.exp(-.02*dt))+.05*pc/600*dt;
    cell.plants=Math.min(pc,Math.max(0,cell.plants));
    // 1回の刻みで起きる割合は、時間刻みに応じて 1-e^(-dt/τ) で決める。
    const within=(tau:number)=>1-Math.exp(-dt/tau);
    // 藻は時間に比例して育つ分だけ食べられる。
    let algae=ac*.8*dt/REGION_STEP*settings.food/72;
    const herb=cell.pops.filter(p=>speciesById.get(p.s)?.genes.diet!=='meat');
    const prey=herb.reduce((a,p)=>a+p.n,0);
    const landN=cell.pops.filter(p=>speciesById.has(p.s)&&!waterOnly(speciesById.get(p.s)!.genes)).reduce((a,p)=>a+p.n,0);
    const waterN=cell.pops.reduce((a,p)=>a+p.n,0)-landN;
    let landRoom=Math.max(0,capOf(i,false)-landN), waterRoom=Math.max(0,capOf(i,true)-waterN);
    const want=optimum(i);
    for(const p of [...cell.pops]){
      const sp=speciesById.get(p.s);
      if(!sp){cell.pops.splice(cell.pops.indexOf(p),1);continue;}
      const genes=genesOf(sp.genes,p.g), water=waterOnly(genes), life=Math.max(60,lifeOf(genes)), need=Math.max(.1,foodDemand(genes))*p.n*dt/120;
      let fed=1;
      if(genes.diet==='meat'||genes.diet==='mixed'){
        // 捕食：獲物が多いほど狩りやすく、多すぎると飽和する。
        const rate=.6*p.n*prey/(prey+20+p.n*4)*dt/120*(genes.diet==='mixed'?.5:1), kills=Math.min(rate,prey*within(25));
        let left=kills;
        for(const h of herb){if(left<=0||h===p)continue;const take=Math.min(h.n*within(25),left*h.n/Math.max(1e-6,prey));h.n-=take;left-=take;state.stats.deaths+=take;}
        fed=Math.min(1,(kills-left)/Math.max(1e-6,need*(genes.diet==='mixed'?.5:1)));
      }
      if(genes.diet!=='meat'){
        const share=need*(genes.diet==='mixed'?.5:1), pool=water?algae:cell.plants, eaten=Math.min(pool,share);
        if(water)algae-=eaten;else cell.plants-=eaten;
        const part=eaten/Math.max(1e-6,share);
        fed=genes.diet==='mixed'?Math.min(1,(fed+part)/2):part;
      }
      // 陸と水の領域で、それぞれ空いた縄張りの余地を計算する。
      const cap=Math.max(.5,capOf(i,water)), crowd=(water?waterN:landN)/cap;
      // 環境への合い方：寒い地域で寒さに弱い、暑い地域で暑さに弱いと増えにくい（地域ごとに強い種族が変わる）。
      const fit=1-.6*Math.max(0,want.cold-p.g[iCold])-.6*Math.max(0,want.heat-p.g[iHeat]);
      const fertile=p.n*(3.8/life)*fit*(.55+genes.fertility*.45)*dt;
      const room=water?waterRoom:landRoom;
      const births=p.n>=1.5?Math.min(globalRoom,room,fertile*fed*Math.max(0,1-crowd)):0;
      globalRoom-=births;
      if(water)waterRoom-=births;else landRoom-=births;
      if(p.n<1.5)rejected.mate+=fertile;
      else{
        rejected.food+=fertile*(1-fed);
        rejected.space+=fertile*fed-births;
      }
      const deaths=Math.min(p.n+births,p.n*(1/life)*(1+2.5*(1-fed)+Math.max(0,crowd-1))*dt);
      p.n=Math.max(0,p.n+births-deaths);
      state.stats.births+=births;state.stats.deaths+=deaths;
      // 遺伝：生まれた分だけ平均が少しずれ（突然変異）、環境に合う方向へ少し寄る（選択）。
      if(births>0&&p.n>0){
        const share=births/p.n;
        for(let k=0;k<p.g.length;k++){
          const u=Math.max(1e-9,rng()), v=rng();
          p.g[k]+=Math.sqrt(-2*Math.log(u))*Math.cos(6.283*v)*mutation*Math.sqrt(share);
        }
        p.g[iCold]+=(want.cold-p.g[iCold])*share*.08;p.g[iHeat]+=(want.heat-p.g[iHeat])*share*.08;
        if(water||i.water>.3)p.g[iAqua]+=(want.aquatic-p.g[iAqua])*share*.08;
        for(let k=0;k<p.g.length;k++)p.g[k]=Math.min(1,Math.max(0,p.g[k]));
      }
      // 移住：お腹がすいている・混み合っているほど隣の地域へ移る。
      const leave=p.n*(1-Math.exp(-(.018+.035*(1-fed)+.04*Math.max(0,crowd-.45))*dt/10));
      // 2体以上が同時に移動できる集団から、繁殖可能な小群を送り出す。
      const moving=leave>=2?leave:rng()<leave/2?2:0;
      if(moving>0&&p.n>=moving+2){
        const distant=water?distantWater:distantLand;
        const far=distant.length&&rng()<Math.min(.18,dt/200)?distant[Math.floor(rng()*distant.length)]:undefined;
        const options=far&&far!==i?[far]:adjacent.get(i)!.filter(o=>capOf(o,water)>=3);
        if(options.length){
          const target=options[Math.floor(rng()*options.length)];
          transfers.push({target,pop:{s:p.s,n:p.n,g:[...p.g]},moving});
          p.n-=moving;
        }
      }
      // 種の分岐：基準から十分に離れた個体群は、新しい種族になる。
      // 同じ種族からの分岐は30分（シミュレーション秒）に1回まで。地域ごとに一斉に分かれて種族が細切れになるのを防ぐ。
      if(p.n>=6&&state.t-(lastSplit.get(sp.id)??-1e9)>=SPLIT_GAP&&geneticDistance(genesOf(sp.genes,p.g),sp.genes)>SPECIATION){
        lastSplit.set(sp.id,state.t);
        const id=Math.max(island.nextSpeciesId(),...state.species.map(s=>s.id+1));
        const next:RegionSpecies={id,name:speciesName(id,seed),born:state.t,ancestor:sp.id,genes:genesOf(sp.genes,p.g)};
        state.species.push(next);speciesById.set(id,next);island.registerSpecies(next,next.genes);
        p.s=id;state.stats.speciations++;
      }
    }
    cell.pops=cell.pops.filter(p=>{if(p.n>=.3)return true;state.stats.deaths+=p.n;return false;});
  }
  /** 生きている種族の数を数え、どこにもいなくなった種族を絶滅として記録する。 */
  function census(island:IslandLink){
    const alive=new Set<number>();
    for(const c of cells.values())for(const p of c.pops)alive.add(p.s);
    for(const c of island.state.creatures)alive.add(c.species);
    for(const s of state.species){
      if(!alive.has(s.id)&&s.extinct===undefined){s.extinct=island.state.elapsed;state.stats.extinctions++;}
      else if(alive.has(s.id))s.extinct=undefined;
    }
    return alive;
  }
  // 旧セーブでも次回の分岐までの間隔を保つ。
  for(const sp of state.species)if(sp.ancestor!==null)lastSplit.set(sp.ancestor,Math.max(lastSplit.get(sp.ancestor)??0,sp.born));
  let exchangeAt=state.t;
  /** 計算した地域の数（管理画面の計算量の表示用、保存しない）。 */
  let work=0;
  /** 島との出入り（30秒ごと）。島が混み合えば縁の個体が外へ出て、空いていれば外から1体入る。 */
  function exchange(island:IslandLink,islandLimit:number,follow?:number){
    if(!borders.length)return;
    const count=island.state.creatures.length;
    const crowded=count>=islandLimit*.92;
    const outerOccupied=borders.some(i=>cells.get(`${i.rx},${i.rz}`)?.pops.some(p=>p.n>=1.5));
    if(crowded||(!outerOccupied&&count>=8)){
      const destination=(genes:Genome,x:number,z:number)=>{
        const water=waterOnly(genes);
        return borders.filter(i=>capOf(i,water)>=3).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];
      };
      const group=island.emigrate(follow,(g,x,z)=>Boolean(destination(g,x,z)),!outerOccupied);
      const first=group[0];
      const best=first&&destination(first.genes,first.x,first.z);
      for(const out of group){
        const sp=speciesFor(out.species,island,out.genes);
        if(best&&sp){add(cellOf(`${best.rx},${best.rz}`),out.species,norm(out.genes),1);state.stats.emigrants++;}
      }
    }else if(count<islandLimit*.6){
      const options=borders.flatMap(i=>(cells.get(`${i.rx},${i.rz}`)?.pops??[]).filter(p=>{
        const sp=speciesById.get(p.s);
        return sp&&p.n>=Math.max(6,capOf(i,waterOnly(sp.genes))*.45);
      }).map(p=>({i,p})));
      if(options.length){
        const {i,p}=options[Math.floor(rng()*options.length)], sp=speciesById.get(p.s)!;
        if(island.admit(genesOf(sp.genes,p.g),sp,{x:i.x,z:i.z})!==undefined){p.n-=1;state.stats.immigrants++;}
      }
    }
  }
  return {
    state,
    /** 島の時刻 until まで進める。budget（ミリ秒）を超えたら途中でやめ、次の呼び出しで続ける。 */
    advance(island:IslandLink,until:number,islandLimit:number,budget=8,follow?:number,step=REGION_STEP){
      const start=performance.now();
      while(state.t<until){
        const dt=Math.min(Math.max(REGION_STEP,Math.min(REGION_STEP_MAX,step)),until-state.t);
        transfers=[];
        let population=0;
        for(const cell of cells.values())for(const pop of cell.pops)population+=pop.n;
        globalRoom=Math.max(0,capacityBase*state.density-population);
        for(const [k,cell] of cells){const i=info.get(k)!;stepCell(i,cell,dt,island);work++;if(!cell.pops.length&&cell.plants<=0)cells.delete(k);}
        for(const {target,pop,moving} of transfers)add(cellOf(`${target.rx},${target.rz}`),pop.s,pop.g,moving);
        state.t+=dt;
        if(state.t-exchangeAt>=30){exchangeAt=state.t;exchange(island,islandLimit,follow);census(island);}
        if(performance.now()-start>budget)break;
      }
      state.cells=[...cells.values(),...dormant];
      return state.t>=until;
    },
    /** 統計：外の個体数・地域数・植物量・種族ごとの数。 */
    totals(){
      let creatures=0, plants=0;
      const bySpecies=new Map<number,number>();
      for(const c of cells.values()){plants+=c.plants;for(const p of c.pops){creatures+=p.n;bySpecies.set(p.s,(bySpecies.get(p.s)??0)+p.n);}}
      return {creatures:Math.round(creatures),plants:Math.round(plants),regions:[...cells.values()].filter(c=>c.pops.length).length,bySpecies};
    },
    /** 地域ごとの密度（管理画面のヒートマップ用）。 */
    density(){return [...cells.values()].map(c=>{const i=info.get(c.k)!;return {x:i.x,z:i.z,n:c.pops.reduce((a,p)=>a+p.n,0)};});},
    /** 描画用（LOD 1）：点 (x,z) から range 内の地域の個体群。 */
    near(x:number,z:number,range:number){
      const out:{x:number;z:number;s:number;n:number;genes:Genome}[]=[];
      for(let rz=Math.max(bounds.minZ,Math.floor((z-range)/REGION));rz<=Math.min(bounds.maxZ-1,Math.floor((z+range)/REGION));rz++){
        for(let rx=Math.max(bounds.minX,Math.floor((x-range)/REGION));rx<=Math.min(bounds.maxX-1,Math.floor((x+range)/REGION));rx++){
          const k=`${rx},${rz}`, c=cells.get(k), i=info.get(k);
          if(!c||!i||Math.hypot(i.x-x,i.z-z)>range+REGION)continue;
          for(const p of c.pops){const sp=speciesById.get(p.s);if(sp)out.push({x:i.x,z:i.z,s:p.s,n:p.n,genes:genesOf(sp.genes,p.g)});}
        }
      }
      return out;
    },
    regionCount:()=>[...info.values()].filter(live).length,
    /** 生き物（3体以上）がフィールドの縁（外周から1.5地域以内）まで広がったか。自動でフィールドを広げる合図。 */
    atEdge:()=>[...cells.values()].some(c=>{const i=info.get(c.k)!;return Math.hypot(i.x,i.z)>=field.radius-REGION*1.5&&c.pops.reduce((a,p)=>a+p.n,0)>=3;}),
    /** これまでに計算した地域の回数を返して0に戻す。 */
    takeWork(){const w=work;work=0;return w;},
    /** 外のフィールド全体の住める数の上限（今の密度で）。実際の数は食料・捕食・環境で変わる。 */
    capacity:()=>Math.round(capacityBase*state.density),
    carryingCapacity:()=>Math.round(foodBase*state.density),
    rejected,
    speciesOf:(id:number)=>speciesById.get(id),
    setDensity(value:number){state.density=Math.min(DENSITY_MAX,Math.max(DENSITY_MIN,value));}
  };
}
export type Regions=ReturnType<typeof makeRegions>;

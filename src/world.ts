import { weatheredHeight, type TerrainMark } from './weathering';
export function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let n = Math.imul(seed ^ seed >>> 15, 1 | seed);
    n ^= n + Math.imul(n ^ n >>> 7, 61 | n);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}
export const fields = [
  ['temperature','平均気温',-30,50,19,'℃'], ['humidity','湿度',0,100,68,'%'],
  ['water','水域の割合',5,90,32,'%'], ['plants','植物の豊富さ',5,100,72,'%'],
  ['relief','地形の起伏',10,100,55,'%'], ['gravity','重力',10,200,100,'%'],
  ['oxygen','酸素濃度',8,40,21,'%'], ['day','昼夜の長さ',1,48,24,'時間'],
  ['seasons','季節変化',0,100,65,'%'], ['disasters','自然災害の頻度',0,100,10,'%'],
  ['food','食料資源の豊富さ',0,100,72,'%'], ['mutation','突然変異の発生率',0,100,8,'%'],
  ['evolution','進化速度',10,200,100,'%'], ['size','世界の広さ',24,120,72,'m']
] as const;
export type Settings = Record<typeof fields[number][0], number> & { biome: number };
export const biomes = ['森林','海洋','砂漠','氷雪','火山','熱帯雨林','草原','湿地','地底世界','幻想世界','複合環境','完全ランダム'];
const climates = [
  [19,68,32,72,55],[23,84,83,34,47],[36,12,10,14,59],[-15,48,26,29,79],
  [40,18,13,20,94],[31,94,39,97,63],[22,43,19,69,30],[24,94,60,75,21],
  [12,63,29,24,83],[17,72,43,86,71],[21,55,40,74,76]
];
export function preset(biome: number, seed: number): Settings {
  const rng = random(seed);
  const values = biome === 11 ? fields.slice(0,5).map(([, , min,max]) => Math.round(min + rng()*(max-min))) : climates[biome];
  const result = {biome} as Settings;
  fields.forEach(([key,,,,fallback],i) => result[key] = values[i] ?? fallback);
  return result;
}
export type Point = {x:number; z:number};
export type Feature = Point & {height:number; radius:number; type:'tree'|'rock'|'grass'|'flower'|'reed'; yaw:number; tint:number};
/** 開拓で広がる土地の上限（m、島の半径に足す）。v0.16以前の保存データの、島全体が一様に広がった分。 */
export const MAX_FRONTIER = 8;
/**
 * 開拓地の張り出し（v0.17）。エサを求めた生き物や人が切り開いた方角に、島がいびつに広がる。
 * a は方角（ラジアン）、w は張り出しの幅（ラジアン）、h は張り出した長さ（m）。
 */
export type Lobe = {a:number; w:number; h:number};
/** 張り出しが元の島の縁から伸びられる最大の長さ（m）。 */
export const MAX_REACH = 24;
/** マスターモードでは、島の縁から最大72mまで切り開ける。 */
export const MASTER_REACH = 72;
/** 張り出しの数の上限。 */
export const MAX_LOBES = 40;
const EDGE_STEPS = 720;
/** 張り出しの並びを、地形を作り直す必要があるかの比較に使う文字列にする。 */
export const lobeKey=(lobes:readonly Lobe[]|undefined)=>(lobes??[]).map(l=>`${l.a.toFixed(3)},${l.w.toFixed(3)},${l.h.toFixed(2)}`).join(';');
export const validLobes=(lobes:unknown,reach=MAX_REACH):lobes is Lobe[]=>Array.isArray(lobes)&&lobes.length<=MAX_LOBES&&
  lobes.every(l=>l&&Number.isFinite(l.a)&&Number.isFinite(l.w)&&Number.isFinite(l.h)&&l.w>0&&l.w<=Math.PI&&l.h>=0&&l.h<=reach);
/** 方角 angle で張り出しが伸ばす長さ（m）。縁は少し波打たせ、切り開いた土地らしいいびつな形にする。 */
export function lobeReach(lobes:readonly Lobe[], angle:number, cap=MAX_REACH){
  let reach=0;
  for(const l of lobes){
    let d=Math.abs(angle-l.a)%(Math.PI*2);if(d>Math.PI)d=Math.PI*2-d;
    if(d>=l.w)continue;
    const t=1-(d/l.w)**2;
    reach+=l.h*t*t*(1+.12*Math.sin(angle*9+l.a*5)+.07*Math.sin(angle*23-l.a*3));
  }
  return Math.min(cap,Math.max(0,reach));
}
/**
 * 地形。extra は開拓で一様に広がった分（段階10、古い保存データ）、lobes は方角ごとの張り出し（v0.17）。
 * 元の島（半径 base）の形はそのままに、外側に土地が続く。
 */
export function terrain(seed:number, settings:Settings, extra=0, startingMarks:readonly TerrainMark[]=[], lobes:readonly Lobe[]=[], reachCap=MAX_REACH) {
  const rng = random(seed);
  const base = settings.size * .5, ring = base + Math.max(0, Math.min(MAX_FRONTIER, extra));
  // 方角ごとの土地の縁（半径）。張り出しのある方角だけ遠くまで続く。
  const edges=new Float32Array(EDGE_STEPS+1);
  let half=ring;
  for(let i=0;i<=EDGE_STEPS;i++){const r=ring+lobeReach(lobes,i/EDGE_STEPS*Math.PI*2,reachCap);edges[i]=r;if(r>half)half=r;}
  /** 方角 angle の土地の縁までの距離。 */
  const edgeAt=(angle:number)=>{
    let u=angle/(Math.PI*2);u-=Math.floor(u);
    const f=u*EDGE_STEPS, i=Math.floor(f), t=f-i;
    return edges[i]*(1-t)+edges[Math.min(EDGE_STEPS,i+1)]*t;
  };
  /** 土地の上か（縁から margin 内側まで）。 */
  const inside=(x:number,z:number,margin=.35)=>{const d=Math.hypot(x,z);return d<ring-margin||(d<half-margin&&d<edgeAt(Math.atan2(z,x))-margin);};
  const phase = rng()*6;
  const lakeX = base*.21, lakeZ = base*.09;
  const hillsAt=(x:number,z:number)=>{
    const u=x/base, v=z/base;
    return Math.sin(u*5+phase)*Math.cos(v*4-.8)*.65 +
      Math.cos(u*9-v*2+phase)*Math.sin(v*8+phase)*.22 +
      1.75*Math.exp(-((u+.55)**2+(v+.47)**2)*5) +
      .95*Math.exp(-((u-.56)**2+(v+.53)**2)*11);
  };
  function inner(x:number,z:number) {
    const shore = Math.hypot((x-lakeX)/base, (z-lakeZ)/(base*.88));
    return (shore- (.26+settings.water*.009))*3.25 + hillsAt(x,z)*settings.relief*.025;
  }
  function baseHeight(x:number,z:number) {
    const d=Math.hypot(x,z);
    if(d<=base)return inner(x,z);
    // 開拓した土地：元の島の縁の高さから、起伏を保ちつつゆるやかに下がっていく。
    const ex=x/d*base, ez=z/d*base;
    // 遠くまで切り開いても海に沈みきらないよう、下がり方は途中でゆるやかになる。
    const out=d-base;
    return inner(ex,ez)+(hillsAt(x,z)-hillsAt(ex,ez))*settings.relief*.025-(out<8?out*.05:.4+(out-8)*.012);
  }
  let marks=startingMarks;
  const height=(x:number,z:number)=>marks.length?weatheredHeight(baseHeight(x,z),marks,x,z):baseHeight(x,z);
  const setMarks=(next:readonly TerrainMark[])=>{marks=next;};
  const features:Feature[] = [];
  // 広い島（半径17mより大きい）は、草木の密度が変わらないよう面積に応じて数を増やす。
  for(let i=0;i<Math.round((220+settings.plants*3)*Math.min(5,Math.max(1,(base/17)**2)));i++){
    const a=rng()*Math.PI*2, r=Math.sqrt(rng())*(base-.65);
    const x=Math.cos(a)*r, z=Math.sin(a)*r, y=baseHeight(x,z);
    const s=rng(), tint=rng(), yaw=rng()*6.28;
    let type:Feature['type'];
    if(y < -.55) continue;
    if(y < .21) type='reed';
    else if(s < .115) type='rock';
    else if(s < .12+settings.plants*.0031 && y > .65) type='tree';
    else if(s < .77) type='grass';
    else type='flower';
    const size=rng();
    features.push({x,z,type,tint,yaw,height:type==='tree'?2.5+size*3.8:type==='rock'?.26+size*.8:.23+size*.55,radius:type==='tree'?.45:type==='rock'?.32+size*.62:0});
  }
  const obstacles=features.filter(f=>f.radius>0);
  const walkable=(x:number,z:number,r=.38)=>inside(x,z) && height(x,z)>-.14 &&
    obstacles.every(o=>(x-o.x)**2+(z-o.z)**2>(r+o.radius)**2);
  /** 泳げる水域（ヒレを持つ個体だけが入れる）。 */
  const swimmable=(x:number,z:number)=>inside(x,z) && height(x,z)<=-.14;
  /** 元の島の外に広がった土地の面積（m²）。 */
  let outer=0;
  for(let i=0;i<EDGE_STEPS;i++)outer+=(edges[i]**2-base**2)/2*(Math.PI*2/EDGE_STEPS);
  let dry:number|undefined;
  /** 歩ける陸地のおおよその面積（m²、1m格子で数える）。住める数の上限に使う。 */
  const landArea=()=>dry??=(()=>{let n=0;const n0=Math.floor(-half);for(let x=n0+.5;x<half;x+=1)for(let z=n0+.5;z<half;z+=1)if(inside(x,z,0)&&baseHeight(x,z)>-.14)n++;return n;})();
  return {half,base,ring,lobes:lobes.map(l=>({...l})),edgeAt,inside,outerArea:outer,landArea,baseHeight,height,setMarks,features,obstacles,walkable,swimmable};
}
export type Terrain=ReturnType<typeof terrain>;

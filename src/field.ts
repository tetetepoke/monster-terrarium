// マスターモードの広いフィールド（P13-02）。描画エンジンに依存しない純粋な地形データ。
// 元の島（開拓の張り出しを含む）はそのまま残し、その外側に新しい地形を生成する。
// 地形はチャンク単位で必要なときだけ計算し、メモリに置くチャンクの数には上限を設ける。
import type { Settings } from './world';

/** 島の地形のうち、フィールドが使う部分（world.ts の terrain の戻り値）。 */
export type IslandLand = {
  half:number; base:number;
  edgeAt:(angle:number)=>number;
  baseHeight:(x:number,z:number)=>number;
};
/** 面積の倍率の選択肢（元の島の陸地を1として）。0は「性能に応じた最大」。 */
export const FIELD_SCALES=[1,2,5,10,50,100,1000] as const;
export const MAX_FIELD_SCALE=1000;
/** チャンクの一辺（m）と、1チャンクの格子の数（一辺あたりの区間数）。 */
export const CHUNK=32, CHUNK_RES=16;
/** メモリに置くチャンクの上限。 */
export const CHUNK_CACHE=512;
/** 元の島の縁から、新しい地形へなめらかにつなぐ幅（m）。 */
export const SEAM=14;
/** 水面の高さ（これより低い地点は水）。島の湖と同じ基準。 */
export const WATER_LEVEL=-.14;

/** 地表の種類（Roblox用エクスポートでも使う番号）。 */
export const SURFACES=['island','grass','forest','desert','snow','swamp','beach','rock','lake','sea','river'] as const;
export type Surface=typeof SURFACES[number];

export type Chunk={
  cx:number; cz:number;
  /** (CHUNK_RES+1)² 個の高さ（m）。行が z、列が x。 */
  heights:Float32Array;
  /** CHUNK_RES² 個の地表（SURFACES の番号）。 */
  surface:Uint8Array;
};

/** 性能に応じた最大の倍率。メモリと論理コア数から安全側に見積もる。 */
export function performanceScale(memoryGB=4,cores=4){
  if(memoryGB>=8&&cores>=8)return 1000;
  if(memoryGB>=4&&cores>=4)return 100;
  return 50;
}
/** 倍率を正しい範囲に収める（カスタム指定にも使う）。 */
export const clampScale=(scale:number)=>Number.isFinite(scale)?Math.min(MAX_FIELD_SCALE,Math.max(1,scale)):1;

// 決定的な値ノイズ（シードごとに同じ地形になる）。
function hash(seed:number,x:number,z:number){
  let n=Math.imul(x|0,374761393)^Math.imul(z|0,668265263)^Math.imul(seed|0,1274126177);
  n=Math.imul(n^n>>>13,1274126177);
  return ((n^n>>>16)>>>0)/4294967296;
}
function valueNoise(seed:number,x:number,z:number){
  const x0=Math.floor(x), z0=Math.floor(z), fx=x-x0, fz=z-z0;
  const u=fx*fx*(3-2*fx), v=fz*fz*(3-2*fz);
  const a=hash(seed,x0,z0), b=hash(seed,x0+1,z0), c=hash(seed,x0,z0+1), d=hash(seed,x0+1,z0+1);
  return (a+(b-a)*u)+((c+(d-c)*u)-(a+(b-a)*u))*v;
}
export function fbm(seed:number,x:number,z:number,octaves:number){
  let sum=0, amp=.5, f=1, norm=0;
  for(let i=0;i<octaves;i++){sum+=valueNoise(seed+i*101,x*f,z*f)*amp;norm+=amp;amp*=.5;f*=2.03;}
  return sum/norm;
}
const smooth=(t:number)=>{const k=Math.min(1,Math.max(0,t));return k*k*(3-2*k);};

/**
 * 広いフィールドを作る。scale は元の島の面積に対する倍率。
 * 半径は元の島の外周半径×√scale。外縁はテラリウムらしく崖で終わる。
 */
export function makeField(seed:number,settings:Settings,island:IslandLand,scale:number){
  scale=clampScale(scale);
  const radius=island.half*Math.sqrt(scale);
  const relief=settings.relief/100, wet=settings.water/100, warm=(settings.temperature+30)/80, damp=settings.humidity/100;
  const s=seed^0x5f3759df;
  /** 新しい地形の高さ（島から離れた場所）。大きな起伏、丘、湖のくぼみ、川の谷。 */
  const wild=(x:number,z:number)=>{
    const continent=fbm(s,x/180,z/180,4), hills=fbm(s+7,x/34,z/34,4), basin=fbm(s+13,x/90,z/90,3);
    let h=(continent-.42-wet*.2)*9*(.5+relief)+(hills-.5)*3.2*relief;
    const ridge=Math.max(0,fbm(s+19,x/74,z/74,3)-.53);
    h+=ridge*34*(.45+relief);
    if(basin<.38+wet*.12)h-=(.38+wet*.12-basin)*18;
    // 川：ノイズの尾根に沿って細い谷を刻む。
    // 谷の深さは中心から離れるほどなめらかに浅くなる（段差を作らない）。
    const r=Math.abs(fbm(s+29,x/92,z/92,3)-.5), k=smooth(1-r/.045);
    if(k>0&&h>-.5)h-=(h+.5)*k;
    return h;
  };
  const isRiver=(x:number,z:number)=>Math.abs(fbm(s+29,x/92,z/92,3)-.5)<.02;
  /** 地点の高さ。元の島の上は島の地形そのもの、縁から SEAM の幅でなめらかに新しい地形へ移る。 */
  const height=(x:number,z:number)=>{
    const d=Math.hypot(x,z), edge=island.edgeAt(Math.atan2(z,x)), out=d-edge;
    if(out<=0)return island.baseHeight(x,z);
    // 島のまわり（80m）は陸地が続きやすいよう少し持ち上げ、生き物が外へ渡っていける。
    const lift=(1-smooth(out/80))*1.4;
    let h=wild(x,z)+lift;
    if(out<SEAM){const near=island.baseHeight(x,z);h=near+(h-near)*smooth(out/SEAM);}
    // 外縁の崖：最後の24mで海へ落ちる。
    const rim=radius-d;
    if(rim<24)h=h*smooth(rim/24)+(-4)*(1-smooth(rim/24));
    return h;
  };
  const inIsland=(x:number,z:number)=>Math.hypot(x,z)<island.edgeAt(Math.atan2(z,x));
  const inField=(x:number,z:number)=>Math.hypot(x,z)<radius;
  /** 地表の種類。 */
  const surfaceAt=(x:number,z:number,h=height(x,z)):Surface=>{
    if(inIsland(x,z))return 'island';
    if(h<=WATER_LEVEL)return radius-Math.hypot(x,z)<24?'sea':isRiver(x,z)?'river':'lake';
    if(h<.15)return 'beach';
    const temp=warm-h*.04+(fbm(s+41,x/260,z/260,2)-.5)*.5, moist=damp+(fbm(s+53,x/55,z/55,3)-.5)*.85;
    if(h>5.5)return temp<.35?'snow':'rock';
    if(temp<.25)return 'snow';
    if(moist<.3&&temp>.55)return 'desert';
    if(moist>.8&&h<1.2)return 'swamp';
    return moist>.46?'forest':'grass';
  };
  const cache=new Map<string,Chunk>();
  /** チャンクを作る（または覚えているものを返す）。古いものから捨て、上限を超えない。 */
  const chunk=(cx:number,cz:number):Chunk=>{
    const key=`${cx},${cz}`, hit=cache.get(key);
    if(hit){cache.delete(key);cache.set(key,hit);return hit;}
    const n=CHUNK_RES+1, step=CHUNK/CHUNK_RES, heights=new Float32Array(n*n), surface=new Uint8Array(CHUNK_RES*CHUNK_RES);
    for(let j=0;j<n;j++)for(let i=0;i<n;i++)heights[j*n+i]=height(cx*CHUNK+i*step,cz*CHUNK+j*step);
    for(let j=0;j<CHUNK_RES;j++)for(let i=0;i<CHUNK_RES;i++){
      const x=cx*CHUNK+(i+.5)*step, z=cz*CHUNK+(j+.5)*step;
      surface[j*CHUNK_RES+i]=SURFACES.indexOf(surfaceAt(x,z));
    }
    const made={cx,cz,heights,surface};
    cache.set(key,made);
    while(cache.size>CHUNK_CACHE)cache.delete(cache.keys().next().value!);
    return made;
  };
  /** 地点 (x,z) を中心に、半径 range（m）にかかるチャンクの座標（フィールドの外は除く）。 */
  const chunksAround=(x:number,z:number,range:number)=>{
    const list:{cx:number;cz:number}[]=[];
    const c0=Math.floor((x-range)/CHUNK), c1=Math.floor((x+range)/CHUNK), r0=Math.floor((z-range)/CHUNK), r1=Math.floor((z+range)/CHUNK);
    for(let cz=r0;cz<=r1;cz++)for(let cx=c0;cx<=c1;cx++){
      const nx=Math.max(cx*CHUNK,Math.min(x,(cx+1)*CHUNK)), nz=Math.max(cz*CHUNK,Math.min(z,(cz+1)*CHUNK));
      if(Math.hypot(nx-x,nz-z)<=range&&Math.hypot(nx,nz)<radius)list.push({cx,cz});
    }
    return list;
  };
  /** フィールド全体のチャンク数（エクスポートや見積もりに使う）。 */
  const chunkCount=()=>{const c=Math.ceil(radius/CHUNK);return (2*c)**2;};
  return {seed,scale,radius,height,surfaceAt,inIsland,inField,chunk,chunksAround,chunkCount,cached:()=>cache.size};
}
export type Field=ReturnType<typeof makeField>;

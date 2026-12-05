// 生態系タイルの地形（大規模世界育成計画 Phase 2）。
// フィールドの一区画（正方形）を、島の地形（world.ts の terrain）と同じ形のオブジェクトにして、
// 島と同じ ecosystem() をそのまま動かせるようにする。座標はタイルの中心を原点にした局所座標。
// 元の島の上は島の生態系に任せるため、ここでは歩けない土地として扱う。
import type { Field } from './field';
import type { Feature, Settings, Terrain } from './world';
import { weatheredHeight, type TerrainMark } from './weathering';

/** タイルの一辺（m）。Phase 1 の実測で、小さな区画ほど1個体あたりが軽かった。 */
export const TILE=48;
/** タイルの番号（ix,iz）とその中心のワールド座標。 */
export const tileKey=(ix:number,iz:number)=>`${ix},${iz}`;
export const tileCenter=(ix:number,iz:number)=>({x:(ix+.5)*TILE,z:(iz+.5)*TILE});
export const tileOf=(x:number,z:number)=>({ix:Math.floor(x/TILE),iz:Math.floor(z/TILE)});

function hash(seed:number,a:number,b:number){
  let n=Math.imul(a|0,374761393)^Math.imul(b|0,668265263)^Math.imul(seed|0,1274126177);
  n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/4294967296;
}

export function tileLand(field:Field,settings:Settings,ix:number,iz:number){
  const half=TILE/2, {x:ox,z:oz}=tileCenter(ix,iz);
  /** 局所座標がタイルの中（縁から margin 内側）で、元の島の外か。 */
  const inside=(x:number,z:number,margin=.35)=>Math.abs(x)<half-margin&&Math.abs(z)<half-margin&&field.inField(x+ox,z+oz)&&!field.inIsland(x+ox,z+oz);
  const baseHeight=(x:number,z:number)=>field.height(x+ox,z+oz);
  let marks:readonly TerrainMark[]=[];
  const height=(x:number,z:number)=>marks.length?weatheredHeight(baseHeight(x,z),marks,x,z):baseHeight(x,z);
  const setMarks=(next:readonly TerrainMark[])=>{marks=next;};
  // 草木・岩・葦：島と同じ密度の目安（島の地形と同じ種類・大きさ）を、地表の種類で増減させる。
  const features:Feature[]=[];
  const count=Math.round((220+settings.plants*3)/(Math.PI*17*17)*TILE*TILE);
  for(let i=0;i<count;i++){
    const u=hash(field.seed,ix*7919+i,iz),v=hash(field.seed+1,iz*7919+i,ix),s=hash(field.seed+2,i,ix*31+iz);
    const x=(u-.5)*(TILE-1.3), z=(v-.5)*(TILE-1.3);
    if(!inside(x,z,.3))continue;
    const y=baseHeight(x,z), surface=field.surfaceAt(x+ox,z+oz,y);
    const tint=hash(field.seed+3,i,ix), yaw=hash(field.seed+4,i,iz)*6.28, size=hash(field.seed+5,i,ix+iz);
    let type:Feature['type'];
    if(y<-.55)continue;
    const trees=surface==='forest'?.2:surface==='swamp'?.06:surface==='snow'?.04:surface==='desert'?.005:.03;
    const plants=surface==='desert'?.35:surface==='snow'?.45:surface==='rock'?.3:1;
    if(y<.21)type='reed';
    else if(s<.09)type='rock';
    else if(s<.09+trees&&y>.4)type='tree';
    else if(hash(field.seed+6,i,iz)>plants)continue;
    else if(s<.77)type='grass';
    else type='flower';
    features.push({x,z,type,tint,yaw,height:type==='tree'?2.5+size*3.8:type==='rock'?.26+size*.8:.23+size*.55,radius:type==='tree'?.45:type==='rock'?.32+size*.62:0});
  }
  const obstacles=features.filter(f=>f.radius>0);
  const walkable=(x:number,z:number,r=.38)=>inside(x,z)&&height(x,z)>-.14&&obstacles.every(o=>(x-o.x)**2+(z-o.z)**2>(r+o.radius)**2);
  const swimmable=(x:number,z:number)=>inside(x,z)&&height(x,z)<=-.14;
  /** 方角 angle の縁（正方形）までの距離。 */
  const edgeAt=(angle:number)=>half/Math.max(Math.abs(Math.cos(angle)),Math.abs(Math.sin(angle)),1e-6);
  let dry:number|undefined;
  const landArea=()=>dry??=(()=>{let n=0;for(let x=-half+.5;x<half;x+=1)for(let z=-half+.5;z<half;z+=1)if(inside(x,z,0)&&baseHeight(x,z)>-.14)n++;return n;})();
  return {half,base:half,ring:half,lobes:[],edgeAt,inside,outerArea:0,landArea,baseHeight,height,setMarks,features,obstacles,walkable,swimmable,
    /** タイルの中心のワールド座標（局所座標＋この値＝ワールド座標）。 */
    origin:{x:ox,z:oz},ix,iz};
}
export type TileLand=ReturnType<typeof tileLand>;
/** 島と同じ生態系に渡すための型（地形オブジェクトとして同じ形）。 */
export const asTerrain=(land:TileLand)=>land as unknown as Terrain;

import { fbm, makeField, WATER_LEVEL, type IslandLand, type Surface } from './field';
import { REGION, type RegionState } from './regions';
import type { Settings } from './world';

export type PlanetSave={active:boolean; hemisphere:number; originalScale:number};
export type Direction={x:number;y:number;z:number};

/** 等積方位図法の2枚の円盤。北側は既存の地図と同じ座標・地域キーを使う。 */
export function planetSave(land:IslandLand,scale:number,regions?:RegionState):PlanetSave{
  let reach=land.half*Math.sqrt(Math.max(1,scale));
  for(const {k} of regions?.cells??[]){
    const [rx,rz]=k.split(',').map(Number);
    if(Number.isFinite(rx)&&Number.isFinite(rz))reach=Math.max(reach,Math.hypot((rx+.5)*REGION,(rz+.5)*REGION));
  }
  return {active:true,hemisphere:Math.ceil(Math.max(320,reach+2*REGION)/REGION)*REGION,originalScale:scale};
}
export function validPlanet(value:PlanetSave|undefined):value is PlanetSave{
  return !!value&&typeof value.active==='boolean'&&Number.isFinite(value.hemisphere)&&value.hemisphere>=320&&
    value.hemisphere<=16384&&value.hemisphere%REGION===0&&Number.isFinite(value.originalScale)&&value.originalScale>=1&&value.originalScale<=1000;
}

export function makePlanet(seed:number,settings:Settings,land:IslandLand&{height?:(x:number,z:number)=>number},saved:PlanetSave){
  const hemisphere=saved.hemisphere, offset=hemisphere*3, radius=hemisphere/Math.SQRT2;
  const former=makeField(seed,settings,land,saved.originalScale);
  const extent=Math.ceil(hemisphere/REGION), split=offset/2;
  const regionBounds={minX:-extent,maxX:extent*4,minZ:-extent,maxZ:extent};
  const southAt=(x:number)=>x>split;
  const inField=(x:number,z:number)=>Math.hypot(x-(southAt(x)?offset:0),z)<=hemisphere;
  function direction(x:number,z:number):Direction{
    const south=southAt(x), cx=south?offset:0;
    const u=(x-cx)/hemisphere, v=z/hemisphere;
    const r2=Math.min(1,u*u+v*v), normal=Math.hypot(u,v);
    const k=normal>0?Math.sqrt(r2*(2-r2))/normal:0;
    return {x:u*k,y:(south?-1:1)*(1-r2),z:v*k};
  }
  function point(n:Direction){
    const k=hemisphere/Math.sqrt(1+Math.abs(n.y));
    return {x:n.x*k+(n.y<0?offset:0),z:n.z*k};
  }
  const inIsland=(x:number,z:number)=>x<split&&former.inIsland(x,z);
  // 地形は3D方向から生成するので、図法の境界および南北の中心で同じ値を返す。
  function noise(n:Direction,frequency:number,salt:number){
    const sx=Math.abs(n.x), sy=Math.abs(n.y), sz=Math.abs(n.z);
    const x=n.x*frequency,y=n.y*frequency,z=n.z*frequency;
    return (sx*fbm(seed+salt,y+.17,z+.3,3)+sy*fbm(seed+salt+11,z+.8,x+.22,3)+sz*fbm(seed+salt+27,x+.43,y+.91,3))/(sx+sy+sz);
  }
  function heightAt(n:Direction,x:number,z:number){
    const distance=Math.hypot(x,z);
    // 岩・湖・森林を含め、今までの地形をそのまま球面の北側へ載せる。
    if(inIsland(x,z))return (land.height??land.baseHeight)(x,z);
    if(x<split&&distance<=former.radius&&saved.originalScale>1)return former.height(x,z);
    const wet=settings.water/100, relief=settings.relief/100;
    const continental=noise(n,radius/95,331), detail=noise(n,radius/25,424);
    const ridge=Math.max(0,noise(n,radius/58,512)-.52);
    let h=(continental-.42-wet*.14)*15+(detail-.5)*2.4+ridge*28*(.3+relief);
    const river=Math.abs(noise(n,radius/62,644)-.5);
    if(river<.024)h-=(1-river/.024)**2*Math.max(0,h+.31);
    if(x<split&&distance<former.radius+48){
      const angle=Math.atan2(z,x), edge=saved.originalScale>1?former.radius:land.edgeAt(angle);
      const ratio=Math.min(1,Math.max(0,(distance-edge)/48)), blend=ratio*ratio*(3-2*ratio);
      const rim=saved.originalScale>1?former.height(Math.cos(angle)*edge,Math.sin(angle)*edge):land.baseHeight(Math.cos(angle)*edge,Math.sin(angle)*edge);
      h=rim+(h-rim)*blend;
    }
    return h;
  }
  const height=(x:number,z:number)=>heightAt(direction(x,z),x,z);
  function surfaceAt(x:number,z:number,h=height(x,z)):Surface{
    if(inIsland(x,z))return 'island';
    if(x<split&&saved.originalScale>1&&Math.hypot(x,z)<=former.radius)return former.surfaceAt(x,z,h);
    const n=direction(x,z);
    if(h<=WATER_LEVEL)return h<-1.6?'sea':Math.abs(noise(n,radius/62,644)-.5)<.022?'river':'lake';
    if(h<.12)return 'beach';
    const temp=1-Math.abs(n.z)*.72+(settings.temperature-20)/100-h*.035;
    const moisture=settings.humidity/100+(noise(n,radius/34,818)-.5)*1.2;
    if(h>7)return temp<.48?'snow':'rock';
    if(temp<.29)return 'snow';
    if(moisture<.33&&temp>.6)return 'desert';
    if(moisture>.74&&h<1.6)return 'swamp';
    return moisture>.48?'forest':'grass';
  }
  function coordinates(n:Direction){
    const p=point(n), h=heightAt(n,p.x,p.z);
    return {...p,height:h,surface:surfaceAt(p.x,p.z,h)};
  }
  function neighbor(rx:number,rz:number,dx:number,dz:number){
    const x=(rx+dx+.5)*REGION,z=(rz+dz+.5)*REGION;
    const south=southAt(x), center=south?offset:0, r=Math.hypot(x-center,z);
    if(r<=hemisphere)return `${rx+dx},${rz+dz}`;
    const k=(hemisphere*2-r)/r;
    return `${Math.floor(((south?0:offset)+(x-center)*k)/REGION)},${Math.floor(z*k/REGION)}`;
  }
  return {radius,hemisphere,offset,former,land,regionBounds,inField,inIsland,height,surfaceAt,direction,point,coordinates,neighbor};
}
export type Planet=ReturnType<typeof makePlanet>;

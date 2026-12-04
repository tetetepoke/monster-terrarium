// マスターモードの広いフィールドの描画（P13-02）。見ている場所の近くのチャンクだけを作り、離れたら捨てる。
// ローポリゴンの見た目に合わせ、三角形ごとに地表の色で塗る。遠いチャンクは粗い格子で作る。
import * as T from 'three';
import { CHUNK, CHUNK_RES, SURFACES, WATER_LEVEL, type Field } from './field';
import type { Genome } from './ecosystem';

/** 島の外の個体群の簡易描画（LOD 1）の最大数。 */
export const CROWD_MAX=900;
export type CrowdSource=(x:number,z:number,range:number)=>{x:number;z:number;s:number;n:number;genes:Genome}[];
const REGION_SIZE=64;
const hash=(a:number,b:number)=>{let n=Math.imul(a|0,374761393)^Math.imul(b|0,668265263);n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/4294967296;};

const COLORS:Record<typeof SURFACES[number],number>={
  island:0x6f9a55, grass:0x7fa75a, forest:0x4f7f45, desert:0xd2bd84, snow:0xe6eef0, swamp:0x5f7552,
  beach:0xd8c9a0, rock:0x8a8478, lake:0x3f7f8c, sea:0x2f6577, river:0x4a8a98
};
/** 1フレームに作るチャンクの数（読み込みで画面が止まらないように）。 */
const BUILD_PER_FRAME=6;

export function fieldView(parent:T.Object3D){
  const group=new T.Group();parent.add(group);
  const material=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2});
  const shown=new Map<string,{mesh:T.Mesh;coarse:boolean}>();
  let field:Field|undefined, next=0, crowdAt=0, source:CrowdSource|undefined;
  // 島の外の個体群（LOD 1）：地域の中を歩き回る簡単な体。数は個体群の数に合わせる（1地域あたり最大24体）。
  const body=new T.IcosahedronGeometry(.5,0);body.scale(1,.75,1.35);
  const crowdMesh=new T.InstancedMesh(body,new T.MeshLambertMaterial({flatShading:true}),CROWD_MAX);
  crowdMesh.count=0;crowdMesh.frustumCulled=false;group.add(crowdMesh);
  type Walker={cx:number;cz:number;r:number;speed:number;phase:number;size:number;water:boolean};
  let walkers:Walker[]=[];
  const matrix=new T.Matrix4(), quat=new T.Quaternion(), up=new T.Vector3(0,1,0), place=new T.Vector3(), scale=new T.Vector3();
  const color=new T.Color();
  function build(cx:number,cz:number,coarse:boolean){
    const chunk=field!.chunk(cx,cz), n=CHUNK_RES+1, skip=coarse?4:1, cells=CHUNK_RES/skip, step=CHUNK/CHUNK_RES;
    const pos:number[]=[], col:number[]=[];
    const at=(i:number,j:number)=>{const h=chunk.heights[j*n+i];return Math.max(h,WATER_LEVEL-.03);};
    for(let j=0;j<cells;j++)for(let i=0;i<cells;i++){
      const i0=i*skip, j0=j*skip, i1=i0+skip, j1=j0+skip;
      const surface=SURFACES[chunk.surface[Math.min(CHUNK_RES-1,j0+(skip>>1))*CHUNK_RES+Math.min(CHUNK_RES-1,i0+(skip>>1))]];
      // 元の島の上は島の描画に任せる。
      if(surface==='island')continue;
      const x0=cx*CHUNK+i0*step, x1=cx*CHUNK+i1*step, z0=cz*CHUNK+j0*step, z1=cz*CHUNK+j1*step;
      const a=[x0,at(i0,j0),z0], b=[x1,at(i1,j0),z0], c=[x0,at(i0,j1),z1], d=[x1,at(i1,j1),z1];
      pos.push(...a,...c,...b,...b,...c,...d);
      color.set(COLORS[surface]).multiplyScalar(.9+.1*Math.sin(x0*.7+z0*1.3));
      for(let k=0;k<6;k++)col.push(color.r,color.g,color.b);
    }
    if(!coarse){
      // 地形と同じメッシュに植生をまとめ、チャンクの破棄と一緒に解放する。
      for(let j=0;j<CHUNK_RES;j++)for(let i=0;i<CHUNK_RES;i++){
        const surface=SURFACES[chunk.surface[j*CHUNK_RES+i]];
        if(surface!=='forest'&&surface!=='grass'&&surface!=='swamp')continue;
        const ix=cx*CHUNK_RES+i, iz=cz*CHUNK_RES+j, u=hash(ix+field!.seed,iz), v=hash(iz-field!.seed,ix);
        const tree=surface==='forest'&&u<.34;
        if(!tree&&u>.62)continue;
        const x=(ix+.2+v*.6)*step,z=(iz+.2+u*.6)*step,y=field!.height(x,z);
        if(y<=WATER_LEVEL||field!.inIsland(x,z)||!field!.inField(x,z))continue;
        const tall=tree?2.7+v*3:.24+v*.45, width=tree?tall*.3:.24;
        color.set(tree?0x32663e:surface==='swamp'?0x809446:0x738c39).multiplyScalar(.85+v*.3);
        for(let side=0;side<4;side++){
          const a=side*Math.PI/2+v,b=a+Math.PI/2;
          pos.push(x+Math.cos(a)*width,y,z+Math.sin(a)*width,x,y+tall,z,x+Math.cos(b)*width,y,z+Math.sin(b)*width);
          for(let k=0;k<3;k++)col.push(color.r,color.g,color.b);
        }
      }
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
    geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);mesh.receiveShadow=false;mesh.castShadow=false;
    return mesh;
  }
  function refreshCrowd(target:T.Vector3,range:number){
    walkers=[];
    if(!field||!source){crowdMesh.count=0;return;}
    const groups=source(target.x,target.z,Math.min(range,260)).sort((a,b)=>Math.hypot(a.x-target.x,a.z-target.z)-Math.hypot(b.x-target.x,b.z-target.z));
    for(const g of groups){
      const count=Math.min(24,Math.round(g.n));
      for(let k=0;k<count&&walkers.length<CROWD_MAX;k++){
        const u=hash(g.s*131+k,Math.round(g.x)*7+Math.round(g.z)), v=hash(k*17+g.s,Math.round(g.z)*5-Math.round(g.x));
        const cx=g.x+(u-.5)*REGION_SIZE*.85, cz=g.z+(v-.5)*REGION_SIZE*.85, water=g.genes.fins&&g.genes.aquatic>.5||false;
        const h=field.height(cx,cz);
        if(!field.inField(cx,cz)||field.inIsland(cx,cz)||Math.hypot(cx-target.x,cz-target.z)>Math.min(range,260)||(water?h>WATER_LEVEL:h<=WATER_LEVEL))continue;
        walkers.push({cx,cz,r:1.5+u*4,speed:(.08+v*.12)*(g.genes.speed??1),phase:u*6.28,size:(.35+(g.genes.size??.7)*.55),water});
        color.setHSL(g.genes.hue??.3,.45,.5);crowdMesh.setColorAt(walkers.length-1,color);
      }
    }
    crowdMesh.count=walkers.length;
    if(crowdMesh.instanceColor)crowdMesh.instanceColor.needsUpdate=true;
  }
  function animateCrowd(time:number){
    if(!field||!walkers.length)return;
    walkers.forEach((w,i)=>{
      const a=w.phase+time*w.speed, x=w.cx+Math.cos(a)*w.r, z=w.cz+Math.sin(a)*w.r;
      const y=w.water?WATER_LEVEL-.05:field!.height(x,z)+w.size*.38+Math.abs(Math.sin(time*6+w.phase))*.05;
      quat.setFromAxisAngle(up,-a);place.set(x,y,z);scale.setScalar(w.size);
      matrix.compose(place,quat,scale);crowdMesh.setMatrixAt(i,matrix);
    });
    crowdMesh.instanceMatrix.needsUpdate=true;
  }
  function clear(){for(const {mesh} of shown.values()){mesh.geometry.dispose();group.remove(mesh);}shown.clear();}
  return {
    get field(){return field;},
    set(value:Field|undefined){if(value!==field){clear();field=value;walkers=[];crowdMesh.count=0;}},
    /** 島の外の個体群の出どころ（マスターモードの地域個体群）。 */
    setCrowd(value:CrowdSource|undefined){source=value;crowdAt=0;},
    /** 見ている点の近くのチャンクを用意し、遠くなったものを捨てる。 */
    update(target:T.Vector3,distance:number,now:number){
      if(field){
        if(now>=crowdAt){crowdAt=now+500;refreshCrowd(target,Math.min(520,Math.max(110,distance*2.4)));}
        animateCrowd(now/1000);
      }
      if(!field||now<next)return;
      next=now+250;
      const range=Math.min(520,Math.max(110,distance*2.4)), detail=Math.max(96,distance*1.1);
      const wanted=new Map<string,{cx:number;cz:number;coarse:boolean}>();
      for(const c of field.chunksAround(target.x,target.z,range)){
        const mx=(c.cx+.5)*CHUNK-target.x, mz=(c.cz+.5)*CHUNK-target.z;
        wanted.set(`${c.cx},${c.cz}`,{...c,coarse:Math.hypot(mx,mz)>detail});
      }
      for(const [key,item] of shown)if(wanted.get(key)?.coarse!==item.coarse){item.mesh.geometry.dispose();group.remove(item.mesh);shown.delete(key);}
      // 近いものから作る。
      const missing=[...wanted.entries()].filter(([key])=>!shown.has(key))
        .sort((a,b)=>Math.hypot((a[1].cx+.5)*CHUNK-target.x,(a[1].cz+.5)*CHUNK-target.z)-Math.hypot((b[1].cx+.5)*CHUNK-target.x,(b[1].cz+.5)*CHUNK-target.z));
      for(const [key,c] of missing.slice(0,BUILD_PER_FRAME)){const mesh=build(c.cx,c.cz,c.coarse);group.add(mesh);shown.set(key,{mesh,coarse:c.coarse});}
      if(missing.length>BUILD_PER_FRAME)next=now;
    },
    count:()=>shown.size,
    crowd:()=>walkers.length,
    dispose(){clear();material.dispose();body.dispose();crowdMesh.dispose();parent.remove(group);}
  };
}

// マスターモードの広いフィールドの描画（P13-02）。見ている場所の近くのチャンクだけを作り、離れたら捨てる。
// ローポリゴンの見た目に合わせ、三角形ごとに地表の色で塗る。遠いチャンクは粗い格子で作る。
import * as T from 'three';
import { CHUNK, CHUNK_RES, SURFACES, WATER_LEVEL, type Field } from './field';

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
  let field:Field|undefined, next=0;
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
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
    geo.computeVertexNormals();
    const mesh=new T.Mesh(geo,material);mesh.receiveShadow=false;mesh.castShadow=false;
    return mesh;
  }
  function clear(){for(const {mesh} of shown.values()){mesh.geometry.dispose();group.remove(mesh);}shown.clear();}
  return {
    get field(){return field;},
    set(value:Field|undefined){if(value!==field){clear();field=value;}},
    /** 見ている点の近くのチャンクを用意し、遠くなったものを捨てる。 */
    update(target:T.Vector3,distance:number,now:number){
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
    dispose(){clear();material.dispose();parent.remove(group);}
  };
}

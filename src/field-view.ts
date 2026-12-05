// マスターモードの広いフィールドの描画（P13-02）。見ている場所の近くのチャンクだけを作り、離れたら捨てる。
// ローポリゴンの見た目に合わせ、三角形ごとに地表の色で塗る。遠いチャンクは粗い格子で作る。
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHUNK, CHUNK_RES, SURFACES, WATER_LEVEL, type Field } from './field';
import { waterOnly } from './animal-shape';
import { REGION } from './regions';
import type { Genome } from './ecosystem';
import { LIFE_MAX, LIVING_MAX, livingView, outerLife, type LifeSeed } from './outer-life';
import type { Creature } from './ecosystem';
/** 生態系タイルの本物の個体の出どころ（大規模世界 Phase 2）。 */
export type LivingSource=(x:number,z:number,range:number)=>{creature:Creature;x:number;z:number}[];

/** 島の外の個体群の簡易描画（LOD 1）の最大数。 */
export const CROWD_MAX=900;
export type CrowdSource=(x:number,z:number,range:number)=>{x:number;z:number;s:number;n:number;genes:Genome}[];

const hash=(a:number,b:number)=>{let n=Math.imul(a|0,374761393)^Math.imul(b|0,668265263);n=Math.imul(n^n>>>13,1274126177);return ((n^n>>>16)>>>0)/4294967296;};

export const FIELD_COLORS:Record<typeof SURFACES[number],number>={
  island:0x6f9a55, grass:0x7fa75a, forest:0x4f7f45, desert:0xd2bd84, snow:0xe6eef0, swamp:0x5f7552,
  beach:0xd8c9a0, rock:0x8a8478, lake:0x3f7f8c, sea:0x2f6577, river:0x4a8a98
};
/** 1フレームに作るチャンクの数（読み込みで画面が止まらないように）。 */
const BUILD_PER_FRAME=6;

export function regionalAnimalGeometry(water:boolean){
  const pieces:T.BufferGeometry[]=[];
  function piece(x:number,y:number,z:number,sx:number,sy:number,sz:number,tone=1){
    const geometry=new T.IcosahedronGeometry(1,0).scale(sx,sy,sz).translate(x,y,z);
    geometry.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(tone),3));
    pieces.push(geometry);
  }
  piece(0,0,0,water?.24:.43,.34,.66);
  piece(0,.18,.51,.28,.26,.32,1.2);
  piece(0,0,-.69,water?.07:.11,water?.34:.11,.28,.7);
  for(const side of [-1,1]){
    piece(side*.19,.27,.65,.07,.07,.065,.055);
    if(water)piece(side*.24,-.07,.02,.19,.055,.21,.8);
    else{
      piece(side*.16,.43,.51,.1,.2,.1,.83);
      for(const z of [-.31,.29])piece(side*.24,-.31,z,.105,.24,.13,.72);
    }
  }
  const geometry=mergeGeometries(pieces);
  for(const part of pieces)part.dispose();
  return geometry;
}

/** 近くの細かい表示（マスターモードの島の外）：地形を1m格子で作り、島と同じ形の木や草を生やす範囲（m）。 */
export const DETAIL_RANGE=56;
/** 近くの生き物を1体ずつ描く範囲（m）。 */
export const LIFE_RANGE=36;
/** 地域を観察するとき、本物の個体を探す範囲（m）。 */
const TILE_FOCUS=40;
export function fieldView(parent:T.Object3D){
  const group=new T.Group();parent.add(group);
  const material=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,polygonOffset:true,polygonOffsetFactor:2,polygonOffsetUnits:2});
  /** level 0＝近く（細かい）、1＝ふつう、2＝遠く（粗い）。 */
  const shown=new Map<string,{mesh:T.Mesh;level:number}>();
  let field:Field|undefined, next=0, crowdAt=0, source:CrowdSource|undefined, lastTime=0, cameraAway=999;
  // 近くの生き物（島と同じモデルで、暮らしを見せる）。
  let living:LivingSource|undefined, livingAt=0;
  const real=livingView(group,(x,z)=>field?field.height(x,z):0,WATER_LEVEL);
  const life=outerLife(group,(x,z)=>field?field.height(x,z):0,(x,z,water)=>Boolean(habitat(x,z,water)),WATER_LEVEL);
  // 島の外の個体群（LOD 1）：地域の中を歩き回る簡単な体。数は個体群の数に合わせる（1地域あたり最大24体）。
  const animalMaterial=new T.MeshLambertMaterial({flatShading:true,vertexColors:true});
  const detailMaterial=new T.MeshLambertMaterial({vertexColors:true,flatShading:true,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
  function animalMesh(water:boolean){
    const geometry=regionalAnimalGeometry(water);
    const mesh=new T.InstancedMesh(geometry,animalMaterial,CROWD_MAX);
    mesh.count=0;mesh.frustumCulled=false;group.add(mesh);
    return mesh;
  }
  const landAnimals=animalMesh(false), waterAnimals=animalMesh(true);
  type Walker={cx:number;cz:number;r:number;speed:number;phase:number;size:number;water:boolean;index:number};
  let walkers:Walker[]=[];
  const matrix=new T.Matrix4(), quat=new T.Quaternion(), up=new T.Vector3(0,1,0), place=new T.Vector3(), scale=new T.Vector3();
  const color=new T.Color();
  /** 近くのチャンク：1m格子の地形（頂点ごとに色を混ぜて島と同じ見た目）と、島と同じ形の木・草・花・岩。 */
  function buildDetail(cx:number,cz:number){
    const f=field!, chunk=f.chunk(cx,cz), res=CHUNK, pos:number[]=[], col:number[]=[];
    const surf=(x:number,z:number)=>SURFACES[chunk.surface[Math.min(CHUNK_RES-1,Math.max(0,Math.floor((z-cz*CHUNK)/(CHUNK/CHUNK_RES))))*CHUNK_RES+Math.min(CHUNK_RES-1,Math.max(0,Math.floor((x-cx*CHUNK)/(CHUNK/CHUNK_RES))))]];
    const hs=new Float32Array((res+1)*(res+1)), cs=new Float32Array((res+1)*(res+1)*3);
    for(let j=0;j<=res;j++)for(let i=0;i<=res;i++){
      const x=cx*CHUNK+i, z=cz*CHUNK+j, h=f.height(x,z), k=j*(res+1)+i;
      hs[k]=Math.max(h,WATER_LEVEL-.03);
      const s=h<=WATER_LEVEL?(surf(x,z)==='sea'?'sea':'lake'):surf(x,z);
      color.set(FIELD_COLORS[s==='island'?'grass':s]).multiplyScalar(.88+.12*hash(Math.round(x*3),Math.round(z*3)));
      cs[k*3]=color.r;cs[k*3+1]=color.g;cs[k*3+2]=color.b;
    }
    for(let j=0;j<res;j++)for(let i=0;i<res;i++){
      const x0=cx*CHUNK+i, z0=cz*CHUNK+j;
      if(f.inIsland(x0+.5,z0+.5)||!f.inField(x0+.5,z0+.5))continue;
      const k=[j*(res+1)+i,j*(res+1)+i+1,(j+1)*(res+1)+i,(j+1)*(res+1)+i+1];
      const v=(n:number,dx:number,dz:number)=>{pos.push(x0+dx,hs[k[n]],z0+dz);col.push(cs[k[n]*3],cs[k[n]*3+1],cs[k[n]*3+2]);};
      v(0,0,0);v(2,0,1);v(1,1,0);v(1,1,0);v(2,0,1);v(3,1,1);
    }
    // 植生：地表に合わせた密度で、針葉樹（三段の円すい）・広葉樹（丸い樹冠）・草・花・岩を置く。
    const tri=(a:number[],b:number[],c:number[],hex:number,shade=1)=>{color.set(hex).multiplyScalar(shade);pos.push(...a,...b,...c);for(let n=0;n<3;n++)col.push(color.r,color.g,color.b);};
    const cone=(x:number,y:number,z:number,r:number,h:number,hex:number,shade:number,sides=6)=>{for(let n=0;n<sides;n++){const a=n/sides*Math.PI*2, b=(n+1)/sides*Math.PI*2;tri([x+Math.cos(a)*r,y,z+Math.sin(a)*r],[x,y+h,z],[x+Math.cos(b)*r,y,z+Math.sin(b)*r],hex,shade*(.85+.15*Math.cos(a)));}};
    const blob=(x:number,y:number,z:number,r:number,hex:number,shade:number)=>{const top=[x,y+r,z], bot=[x,y-r*.6,z];for(let n=0;n<6;n++){const a=n/6*Math.PI*2, b=(n+1)/6*Math.PI*2, p=[x+Math.cos(a)*r,y,z+Math.sin(a)*r], q=[x+Math.cos(b)*r,y,z+Math.sin(b)*r];tri(p,top,q,hex,shade*(.9+.1*Math.cos(a)));tri(q,bot,p,hex,shade*.75);}};
    for(let j=0;j<CHUNK*2;j++)for(let i=0;i<CHUNK*2;i++){
      const ix=cx*CHUNK*2+i, iz=cz*CHUNK*2+j, u=hash(ix*3+f.seed,iz*5), v=hash(iz*7-f.seed,ix*11);
      const x=(ix+.15+v*.7)*.5, z=(iz+.15+u*.7)*.5, s=surf(x,z);
      if(s==='island'||s==='lake'||s==='sea'||s==='river'||f.inIsland(x,z)||!f.inField(x,z))continue;
      const y=f.height(x,z);if(y<=WATER_LEVEL)continue;
      const tree=s==='forest'?.035:s==='swamp'?.012:s==='snow'?.008:s==='grass'?.005:0;
      if(u<tree){
        const tall=2.6+v*3.4, pine=s==='snow'||s==='forest'&&v<.55;
        cone(x,y,z,.12,tall*.35,0x5a4130,1,4);
        if(pine)for(let t=0;t<3;t++)cone(x,y+tall*(.25+t*.22),z,tall*(.26-t*.06),tall*.38,s==='snow'?0x4d6b5a:0x2f5f3c,.85+v*.3);
        else blob(x,y+tall*.62,z,tall*.28,v<.8?0x4f7a3a:0x9a6a34,.85+u*.4);
      }else if(u<tree+(s==='desert'?.01:.09)){
        if(s==='desert')cone(x,y,z,.18,.9+v,0x6f8f4a,1,5);
        else if(v<.12)blob(x,y+.08,z,.08,[0xe6d26a,0xd98fb6,0xf2f2ee][Math.floor(u*97)%3],1);
        else cone(x,y,z,.09+v*.06,.22+v*.28,s==='snow'?0xc7d3cf:0x6f9440,.8+u*.4,3);
      }else if(u>.996)blob(x,y+.12,z,.22+v*.25,0x8a8478,.9);
    }
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(col,3));
    geo.computeVertexNormals();
    return new T.Mesh(geo,detailMaterial);
  }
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
      color.set(FIELD_COLORS[surface]).multiplyScalar(.9+.1*Math.sin(x0*.7+z0*1.3));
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
  function habitat(x:number,z:number,water:boolean){
    return field&&field.inField(x,z)&&!field.inIsland(x,z)&&(field.height(x,z)<=WATER_LEVEL)===water;
  }
  function walker(g:ReturnType<CrowdSource>[number],k:number){
    const water=waterOnly(g.genes);
    const cell=Math.round(g.x)*7+Math.round(g.z);
    for(let attempt=0;attempt<(k===0?96:8);attempt++){
      const u=hash(g.s*131+k+attempt*193,cell), v=hash(k*17+g.s+attempt*127,Math.round(g.z)*5-Math.round(g.x));
      // 最初の個体は、地域の陸・水の割合を調べた格子も探索する。
      const sample=k===0&&attempt>=32?attempt-32:undefined;
      const dx=sample===undefined?u:((sample%8)+.5)/8;
      const dz=sample===undefined?v:(Math.floor(sample/8)+.5)/8;
      const cx=g.x+(dx-.5)*REGION, cz=g.z+(dz-.5)*REGION;
      if(habitat(cx,cz,water))return {cx,cz,r:.65+u*1.3,speed:(.16+v*.18)*(g.genes.speed??1),phase:u*6.28,size:.42+(g.genes.size??.7)*.7,water};
    }
  }
  function refreshCrowd(target:T.Vector3,range:number,now:number){
    walkers=[];
    // 近く（LIFE_RANGE 以内、カメラが寄っているとき）の個体は、島と同じモデルで1体ずつ描く。
    const seeds:LifeSeed[]=[], close=cameraAway<90;
    landAnimals.count=waterAnimals.count=0;
    if(!field||!source)return;
    const groups=source(target.x,target.z,Math.min(range,260)).sort((a,b)=>Math.hypot(a.x-target.x,a.z-target.z)-Math.hypot(b.x-target.x,b.z-target.z));
    // 地域合計が1体以上に丸まり、各種が1体未満の場合も代表を1体表示する。
    const subgroups=new Map<string,ReturnType<CrowdSource>>();
    for(const g of groups){
      const key=`${g.x},${g.z}`, list=subgroups.get(key)??[];
      list.push(g);subgroups.set(key,list);
    }
    for(const list of subgroups.values())if(list.every(g=>g.n<.5)&&list.reduce((n,g)=>n+g.n,0)>=.5){
      list.sort((a,b)=>b.n-a.n);
      groups.push({...list[0],n:1});
    }
    for(const g of groups){
      const count=Math.min(24,Math.round(g.n));
      for(let k=0;k<count&&walkers.length<CROWD_MAX;k++){
        const w=walker(g,k);
        if(!w||Math.hypot(w.cx-target.x,w.cz-target.z)>Math.min(range,260))continue;
        if(close&&seeds.length<LIFE_MAX&&Math.hypot(w.cx-target.x,w.cz-target.z)<LIFE_RANGE){seeds.push({key:`${g.x},${g.z},${g.s},${k}`,genes:g.genes,x:w.cx,z:w.cz,water:w.water});continue;}
        const mesh=w.water?waterAnimals:landAnimals;
        const index=mesh.count++;
        walkers.push({...w,index});
        color.setHSL(g.genes.hue??.3,.62,.53);mesh.setColorAt(index,color);
      }
    }
    for(const mesh of [landAnimals,waterAnimals])if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    life.sync(seeds,now/1000);
  }
  function animateCrowd(time:number){
    if(!field||!walkers.length)return;
    for(const w of walkers){
      const a=w.phase+time*w.speed;
      let x=w.cx+Math.cos(a)*w.r, z=w.cz+Math.sin(a)*w.r;
      if(!habitat(x,z,w.water)){x=w.cx;z=w.cz;}
      const y=w.water?WATER_LEVEL+w.size*.28:field!.height(x,z)+w.size*.56+Math.abs(Math.sin(time*6+w.phase))*.05;
      quat.setFromAxisAngle(up,-a);place.set(x,y,z);scale.setScalar(w.size);
      matrix.compose(place,quat,scale);
      const mesh=w.water?waterAnimals:landAnimals;
      mesh.setMatrixAt(w.index,matrix);
    }
    landAnimals.instanceMatrix.needsUpdate=waterAnimals.instanceMatrix.needsUpdate=true;
  }
  function clear(){for(const {mesh} of shown.values()){mesh.geometry.dispose();group.remove(mesh);}shown.clear();life.clear();real.clear();}
  return {
    get field(){return field;},
    set(value:Field|undefined){if(value!==field){clear();field=value;walkers=[];landAnimals.count=waterAnimals.count=0;}},
    /** 島の外の個体群の出どころ（マスターモードの地域個体群）。 */
    setCrowd(value:CrowdSource|undefined){source=value;crowdAt=0;},
    /** 生態系タイルの本物の個体を描く（undefined で統計の代表に戻す）。 */
    setLiving(value:LivingSource|undefined){living=value;livingAt=0;if(value){walkers=[];landAnimals.count=waterAnimals.count=0;life.clear();}else real.clear();},
    /** 見ている点の近くのチャンクを用意し、遠くなったものを捨てる。 */
    update(target:T.Vector3,distance:number,now:number){
      if(field&&living){
        // 生態系タイルがあるときは、本物の個体を描く（統計の代表は描かない）。
        if(now>=livingAt){livingAt=now+300;real.sync(living(target.x,target.z,Math.min(90,Math.max(LIFE_RANGE,distance*1.4))).sort((a,b)=>Math.hypot(a.x-target.x,a.z-target.z)-Math.hypot(b.x-target.x,b.z-target.z)).slice(0,LIVING_MAX));}
        real.animate(now/1000,(x,z)=>Math.hypot(x-target.x,z-target.z)>LIFE_RANGE*1.6);
      }else if(field){
        cameraAway=distance;
        if(now>=crowdAt){crowdAt=now+500;refreshCrowd(target,Math.min(260,Math.max(36,distance*2.4)),now);}
        animateCrowd(now/1000);
        const dt=Math.min(.1,Math.max(0,(now-lastTime)/1000));lastTime=now;
        life.animate(dt,now/1000,(x,z)=>Math.hypot(x-target.x,z-target.z)>LIFE_RANGE*1.6);
      }
      if(!field||now<next)return;
      next=now+250;
      const range=Math.min(520,Math.max(110,distance*2.4)), detail=Math.max(96,distance*1.1);
      const wanted=new Map<string,{cx:number;cz:number;level:number}>();
      for(const c of field.chunksAround(target.x,target.z,range)){
        const mx=(c.cx+.5)*CHUNK-target.x, mz=(c.cz+.5)*CHUNK-target.z, d=Math.hypot(mx,mz);
        // カメラが寄っているときは、近くのチャンクを細かく作る。
        wanted.set(`${c.cx},${c.cz}`,{...c,level:distance<90&&d<DETAIL_RANGE?0:d>detail?2:1});
      }
      for(const [key,item] of shown)if(wanted.get(key)?.level!==item.level){item.mesh.geometry.dispose();group.remove(item.mesh);shown.delete(key);}
      // 近いものから作る。
      const missing=[...wanted.entries()].filter(([key])=>!shown.has(key))
        .sort((a,b)=>Math.hypot((a[1].cx+.5)*CHUNK-target.x,(a[1].cz+.5)*CHUNK-target.z)-Math.hypot((b[1].cx+.5)*CHUNK-target.x,(b[1].cz+.5)*CHUNK-target.z));
      // 細かいチャンクは重いので、1回に2つまで作る。
      let made=0;
      for(const [key,c] of missing){
        if(made>=BUILD_PER_FRAME||c.level===0&&made>=2)break;
        const mesh=c.level===0?buildDetail(c.cx,c.cz):build(c.cx,c.cz,c.level===2);group.add(mesh);shown.set(key,{mesh,level:c.level});made++;
      }
      if(made<missing.length)next=now;
    },
    focus(x:number,z:number){
      // 生態系タイルでは、その地域の本物の個体のそばへ寄る。
      if(living&&field){const near=living(x,z,TILE_FOCUS).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0];return near?new T.Vector3(near.x,field.height(near.x,near.z),near.z):undefined;}
      const groups=source?.(x,z,REGION/2).filter(g=>g.x===x&&g.z===z).sort((a,b)=>b.n-a.n)??[];
      for(const g of groups){
        const w=walker(g,0);
        if(w&&field)return new T.Vector3(w.cx,w.water?WATER_LEVEL:field.height(w.cx,w.cz),w.cz);
      }
    },
    count:()=>shown.size,
    crowd:()=>walkers.length+life.count()+real.count(),
    lives:()=>life.count(),
    dispose(){clear();life.dispose();real.dispose();detailMaterial.dispose();material.dispose();animalMaterial.dispose();for(const mesh of [landAnimals,waterAnimals]){mesh.geometry.dispose();mesh.dispose();}parent.remove(group);}
  };
}

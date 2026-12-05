import * as T from 'three';
import { WATER_LEVEL } from './field';
import { FIELD_COLORS, regionalAnimalGeometry, type CrowdSource } from './field-view';
import { bodySize, waterOnly } from './animal-shape';
import type { State } from './ecosystem';
import { REGION } from './regions';
import type { Planet } from './planet';

const FACE_CHUNKS=4, LOW=8, HIGH=24, MAX_NEAR=144, MAX_TREES=170;
const up=new T.Vector3(0,1,0);
const forward=new T.Vector3(0,0,-1);
const axisX=new T.Vector3(1,0,0), axisZ=new T.Vector3(0,0,1);
const faces=[
  (u:number,v:number)=>[1,v,-u],(u:number,v:number)=>[-1,v,u],
  (u:number,v:number)=>[u,1,-v],(u:number,v:number)=>[u,-1,v],
  (u:number,v:number)=>[u,v,1],(u:number,v:number)=>[-u,v,-1]
];
type Tile={face:number;i:number;j:number;normal:T.Vector3;mesh:T.Mesh;low:T.BufferGeometry;detail?:T.BufferGeometry};
type Animal={id:number|string;point:T.Vector3;water:boolean;size:number;tint:number;angle:number;phase?:number;anchor?:{x:number;z:number}};
type Sources={state():State|undefined;groups:CrowdSource;density():{x:number;z:number;n:number}[];follow(id:number|undefined):void};

export function planetView(renderer:T.WebGLRenderer){
  const canvas=renderer.domElement, scene=new T.Scene(), camera=new T.PerspectiveCamera(42,1,.1,10000);
  scene.background=new T.Color(0x111c2b);
  scene.add(new T.HemisphereLight(0xe6f4ff,0x616d52,2));
  const sun=new T.DirectionalLight(0xffeccd,2.1);sun.position.set(9,8,-5);scene.add(sun);
  const terrainMaterial=new T.MeshLambertMaterial({vertexColors:true});
  const animalMaterial=new T.MeshLambertMaterial({vertexColors:true,flatShading:true});
  const animals=[false,true].map(water=>{
    const mesh=new T.InstancedMesh(regionalAnimalGeometry(water),animalMaterial,MAX_NEAR);
    mesh.count=0;mesh.frustumCulled=false;scene.add(mesh);return mesh;
  });
  const treeMesh=new T.InstancedMesh(new T.ConeGeometry(.8,2,5),new T.MeshLambertMaterial({color:0x32623c}),MAX_TREES);
  treeMesh.count=0;treeMesh.frustumCulled=false;scene.add(treeMesh);
  const dotGeometry=new T.BufferGeometry(), dotMaterial=new T.PointsMaterial({color:0xffd078,size:4,sizeAttenuation:false});
  const dotPositions=new T.BufferAttribute(new Float32Array(1001*3),3);
  dotGeometry.setAttribute('position',dotPositions);
  dotGeometry.setDrawRange(0,0);
  const dots=new T.Points(dotGeometry,dotMaterial);dots.frustumCulled=false;scene.add(dots);
  const tiles:Tile[]=[], viewport=new T.Vector2(), prefer=new T.Quaternion(), shown=new T.Quaternion();
  const turn=new T.Quaternion(), yaw=new T.Quaternion(), color=new T.Color(), matrix=new T.Matrix4();
  const normal=new T.Vector3(), scratch=new T.Vector3(), scale=new T.Vector3(), location=new T.Vector3();
  const center=new T.Vector3(), look=new T.Vector3();
  const objects:Animal[]=[];
  const markers:{x:number;z:number;point:T.Vector3;creature?:number}[]=[];
  let world:Planet|undefined, source:Sources|undefined, previous=0, nextDetail=0, nextLife=0, nextDots=0;
  let altitude=1, shownAltitude=1, tracking:number|string|undefined, drawn=0;

  function cube(face:number,u:number,v:number){const [x,y,z]=faces[face](u,v);return new T.Vector3(x,y,z).normalize();}
  function surface(face:number,u:number,v:number){
    const n=cube(face,u,v), tile=world!.coordinates(n);
    return {n,h:Math.max(tile.height,WATER_LEVEL),surface:tile.surface};
  }
  function geometry(face:number,i:number,j:number,res:number,low?:T.BufferGeometry){
    const position:number[]=[], normals:number[]=[], colors:number[]=[], indices:number[]=[];
    const width=2/FACE_CHUNKS, u0=-1+i*width,v0=-1+j*width;
    for(let row=0;row<=res;row++)for(let col=0;col<=res;col++){
      const u=u0+width*col/res,v=v0+width*row/res;
      const {n,h,surface:kind}=surface(face,u,v);
      location.copy(n).multiplyScalar(world!.radius+h);
      // 細分化したチャンクの外周を粗い隣と同じ線分に載せる。
      if(low&&(row===0||row===res||col===0||col===res)){
        const attr=low.getAttribute('position'), horizontal=row===0||row===res;
        const t=(horizontal?col:row)*LOW/res, a=Math.floor(t), b=Math.min(LOW,a+1);
        const idx=(k:number)=>horizontal?(row===0?0:LOW)*(LOW+1)+k:k*(LOW+1)+(col===0?0:LOW);
        location.fromBufferAttribute(attr,idx(a)).lerp(scratch.fromBufferAttribute(attr,idx(b)),t-a);
      }
      color.set(FIELD_COLORS[kind]).multiplyScalar(.83+.16*Math.sin(n.x*132+n.z*154)+Math.min(.15,h*.016));
      position.push(location.x,location.y,location.z);normals.push(n.x,n.y,n.z);colors.push(color.r,color.g,color.b);
      if(row<res&&col<res){const a=row*(res+1)+col;indices.push(a,a+1,a+res+1,a+1,a+res+2,a+res+1);}
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(position,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setIndex(indices);g.computeBoundingSphere();return g;
  }
  function globeDistance(){
    const aspect=Math.max(.2,canvas.clientWidth/Math.max(1,canvas.clientHeight));
    const fov=T.MathUtils.degToRad(camera.fov/2);
    const narrow=Math.atan(Math.tan(fov)*Math.min(1,aspect));
    return world!.radius*(1.1/Math.sin(narrow)-1);
  }
  function home(){
    if(!world)return;
    clearTracking();
    prefer.setFromAxisAngle(axisX,.69);
    altitude=globeDistance();
  }
  function clearTracking(){if(tracking!==undefined){tracking=undefined;source?.follow(undefined);}}
  function focusPoint(point:T.Vector3,distance:number){
    normal.copy(point).normalize();
    // 現在の見上げ方向を保ちながら、短い弧で注視点を移動する。
    scratch.copy(up).applyQuaternion(prefer);
    turn.setFromUnitVectors(scratch,normal);
    prefer.premultiply(turn).normalize();altitude=distance;
  }
  function place(x:number,z:number,lift=0){
    const n=world!.direction(x,z), h=Math.max(world!.height(x,z),WATER_LEVEL);
    return new T.Vector3(n.x,n.y,n.z).multiplyScalar(world!.radius+h+lift);
  }
  function habitat(x:number,z:number,water:boolean){
    return world!.inField(x,z)&&!world!.inIsland(x,z)&&(world!.height(x,z)<=WATER_LEVEL)===water;
  }
  function sample(x:number,z:number,species:number,k:number,water:boolean){
    for(let attempt=0;attempt<80;attempt++){
      const t=(species+1)*31.7+(k+1)*11.31+attempt*19.97+x*.43+z*.72;
      const u=Math.sin(t)*43758.5453,v=Math.sin(t*1.433)*24634.6374;
      const grid=attempt-16;
      const dx=attempt<16?u-Math.floor(u):(grid%8+.5)/8;
      const dz=attempt<16?v-Math.floor(v):(Math.floor(grid/8)+.5)/8;
      const a=x+(dx-.5)*REGION,b=z+(dz-.5)*REGION;
      if(habitat(a,b,water))return {x:a,z:b};
    }
  }
  function regionalGroups(x:number,z:number,range:number){
    const found=source?.groups(x,z,range)??[];
    const shift=x>world!.offset/2?-world!.offset:world!.offset;
    if(Math.hypot(x-(shift<0?world!.offset:0),z)>world!.hemisphere-range)found.push(...(source?.groups(x+shift,z,range)??[]));
    return found;
  }
  function observeRegion(x:number,z:number){
    if(!world||!source)return false;
    const groups=source.groups(x,z,REGION/2).filter(g=>g.x===x&&g.z===z&&g.n>0).sort((a,b)=>b.n-a.n);
    for(const g of groups){
      const p=sample(x,z,g.s,0,waterOnly(g.genes));
      if(!p)continue;
      clearTracking();focusPoint(place(p.x,p.z),8);nextLife=0;return true;
    }
    return false;
  }
  function rebuildLife(focus:T.Vector3){
    objects.length=0;
    const state=source?.state(), {x,z}=world!.point(focus);
    const maxDistance=Math.min(145,Math.max(38,shownAltitude*2.2));
    const centerPoint=focus.clone().multiplyScalar(world!.radius);
    const inRange=(p:T.Vector3)=>p.distanceToSquared(centerPoint)<maxDistance**2;
    if(state)for(const c of state.creatures){
      const size=bodySize(c.genes), aquatic=waterOnly(c.genes);
      const point=place(c.x,c.z,Math.min(2,c.flying?1.7:0)+size*(aquatic?.3:.55));
      if(inRange(point)||tracking===c.id)objects.push({id:c.id,point,water:aquatic,size,tint:c.genes.hue,angle:c.angle});
    }
    const groups=regionalGroups(x,z,maxDistance+REGION);
    const ordered=groups.map(g=>({g,dist:place(g.x,g.z).distanceToSquared(centerPoint)})).sort((a,b)=>a.dist-b.dist);
    for(const {g} of ordered){
      if(g.n<=0)continue;
      const count=Math.min(9,Math.max(1,Math.round(g.n))), water=waterOnly(g.genes);
      for(let k=0;k<count&&objects.length<MAX_NEAR;k++){
        const p=sample(g.x,g.z,g.s,k,water);
        if(!p)continue;
        const size=Math.max(.47,bodySize(g.genes)), point=place(p.x,p.z,size*(water?.3:.55));
        const id=`${g.x},${g.z},${g.s},${k}`;
        if(inRange(point)||tracking===id)objects.push({id,point,water,size,tint:g.genes.hue,angle:k*2.31,phase:k*1.9+g.s,anchor:p});
      }
    }
    treeMesh.count=0;
    function tree(x:number,z:number,size:number){
      if(treeMesh.count>=MAX_TREES)return;
      const p=place(x,z,size);
      if(!inRange(p))return;
      turn.setFromUnitVectors(up,normal.copy(p).normalize());matrix.compose(p,turn,scale.set(size*.65,size,size*.65));
      treeMesh.setMatrixAt(treeMesh.count++,matrix);
    }
    for(const t of state?.trees??[])if(!t.dead)tree(t.x,t.z,t.height*.48*Math.max(.2,t.growth??1));
    for(const shift of [0,x>world!.offset/2?-world!.offset:world!.offset]){
      const centerX=x+shift;
      for(let rz=Math.floor((z-maxDistance)/7);rz<=Math.floor((z+maxDistance)/7)&&treeMesh.count<MAX_TREES;rz++){
        for(let rx=Math.floor((centerX-maxDistance)/7);rx<=Math.floor((centerX+maxDistance)/7)&&treeMesh.count<MAX_TREES;rx++){
          const ax=rx*7+2*Math.sin(rx*4+rz),az=rz*7+2*Math.cos(rz*4+rx);
          if(Math.hypot(ax-centerX,az-z)<maxDistance&&world!.inField(ax,az)&&world!.surfaceAt(ax,az)==='forest'){
            const t=1.3+Math.abs(Math.sin(ax+az))*.8;tree(ax,az,t);
          }
        }
      }
    }
    treeMesh.instanceMatrix.needsUpdate=true;
  }
  function drawLife(now:number){
    for(const mesh of animals)mesh.count=0;
    const state=source?.state();
    for(const item of objects){
      if(typeof item.id==='number'){
        const c=state?.creatures.find(c=>c.id===item.id);
        if(!c)continue;
        item.angle=c.angle;item.point.copy(place(c.x,c.z,item.size*(item.water?.3:.55)+(c.flying?1.7:0)));
      }else if(item.anchor&&item.phase!==undefined){
        const angle=now*.0006+item.phase, x=item.anchor.x+Math.cos(angle)*1.4,z=item.anchor.z+Math.sin(angle)*1.4;
        if(habitat(x,z,item.water)){
          item.point.copy(place(x,z,item.size*(item.water?.3:.55)));
          item.angle=-angle;
        }
      }
      const mesh=animals[item.water?1:0], rad=normal.copy(item.point).normalize();
      if(mesh.count>=MAX_NEAR||camera.position.dot(rad)<world!.radius-.6)continue;
      turn.setFromUnitVectors(up,rad);
      const angle=item.angle;
      yaw.setFromAxisAngle(up,angle);turn.multiply(yaw);
      const lift=item.phase===undefined?0:Math.sin(now*.006+item.phase)*.07;
      location.copy(item.point).addScaledVector(rad,lift);
      matrix.compose(location,turn,scale.setScalar(item.size));mesh.setMatrixAt(mesh.count,matrix);
      color.setHSL(item.tint??.3,.63,.55);mesh.setColorAt(mesh.count++,color);
    }
    for(const mesh of animals){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;}
    drawn=animals[0].count+animals[1].count;
  }
  function rebuildDots(){
    markers.length=0;
    const island=source?.state()?.creatures[0];
    if(island)markers.push({x:island.x,z:island.z,point:place(island.x,island.z,2),creature:island.id});
    const cells=(source?.density()??[]).filter(c=>c.n>=.5).sort((a,b)=>b.n-a.n);
    for(const c of cells.slice(0,1000)){
      markers.push({...c,point:place(c.x,c.z,2)});
    }
    for(const [i,{point}] of markers.entries())dotPositions.setXYZ(i,point.x,point.y,point.z);
    dotPositions.needsUpdate=true;
    dotGeometry.setDrawRange(0,markers.length);
  }
  function detail(focus:T.Vector3){
    const wanted=new Set(shownAltitude<world!.radius*.28?[...tiles].sort((a,b)=>b.normal.dot(focus)-a.normal.dot(focus)).slice(0,4):[]);
    for(const tile of tiles)if(tile.detail&&!wanted.has(tile)){tile.mesh.geometry=tile.low;tile.detail.dispose();tile.detail=undefined;}
    const missing=[...wanted].find(t=>!t.detail);
    if(missing){
      const res=Math.min(96,Math.max(HIGH,Math.ceil(world!.radius/85)*LOW));
      missing.detail=geometry(missing.face,missing.i,missing.j,res,missing.low);missing.mesh.geometry=missing.detail;
    }
  }
  function tap(clientX:number,clientY:number){
    const rect=canvas.getBoundingClientRect(), x=(clientX-rect.left)/rect.width*2-1,y=1-(clientY-rect.top)/rect.height*2;
    let best:Animal|undefined,marker:typeof markers[number]|undefined,distance=.14;
    const gap=(point:T.Vector3)=>{
      if(camera.position.dot(normal.copy(point).normalize())<world!.radius-.4)return Infinity;
      scratch.copy(point).project(camera);
      return scratch.z>=1?Infinity:Math.hypot(scratch.x-x,scratch.y-y);
    };
    if(shownAltitude<world!.radius*.58)for(const animal of objects){
      const d=gap(animal.point);if(d<distance){distance=d;best=animal;}
    }
    if(best){
      tracking=best.id;
      source?.follow(typeof best.id==='number'?best.id:undefined);
      focusPoint(best.point,Math.min(altitude,8));return;
    }
    for(const dot of markers){const d=gap(dot.point);if(d<distance){distance=d;marker=dot;}}
    if(marker?.creature!==undefined)follow(marker.creature);
    else if(marker)observeRegion(marker.x,marker.z);
  }

  const pointers=new Map<number,{x:number;y:number;startX:number;startY:number;pinching:boolean}>();
  const gap=()=>{const [a,b]=pointers.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;};
  function zoom(factor:number){altitude=T.MathUtils.clamp(altitude*factor,2.4,globeDistance());}
  canvas.addEventListener('pointerdown',e=>{
    if(!world)return;
    e.stopImmediatePropagation();canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,pinching:false});
    if(pointers.size>1)for(const p of pointers.values())p.pinching=true;
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(!world)return;
    e.stopImmediatePropagation();
    const p=pointers.get(e.pointerId);if(!p)return;
    const before=gap(),dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
    if(Math.hypot(p.x-p.startX,p.y-p.startY)>4||before)clearTracking();
    if(before){const after=gap();if(after)zoom(before/after);return;}
    const sensitivity=.006*T.MathUtils.clamp(altitude/world.radius,.04,1);
    turn.setFromAxisAngle(axisZ,dx*sensitivity);prefer.multiply(turn);
    turn.setFromAxisAngle(axisX,-dy*sensitivity);prefer.multiply(turn).normalize();
  },true);
  for(const type of ['pointerup','pointercancel'] as const)canvas.addEventListener(type,e=>{
    if(!world)return;
    e.stopImmediatePropagation();
    const p=pointers.get(e.pointerId),single=pointers.size===1;
    pointers.delete(e.pointerId);
    if(type==='pointerup'&&single&&p&&!p.pinching&&Math.hypot(e.clientX-p.startX,e.clientY-p.startY)<5)tap(e.clientX,e.clientY);
  },true);
  canvas.addEventListener('wheel',e=>{
    if(!world)return;
    e.preventDefault();e.stopImmediatePropagation();zoom(Math.exp(T.MathUtils.clamp(e.deltaY*.0015,-.5,.5)));
  },{capture:true,passive:false});

  function follow(id:number){
    if(!world)return;
    const c=source?.state()?.creatures.find(c=>c.id===id);
    if(!c)return;
    tracking=id;focusPoint(place(c.x,c.z),8);nextLife=0;source?.follow(id);
  }
  return {
    set(value:Planet|undefined,sources?:Sources){
      if(value===world){source=sources;return;}
      const keepCamera=!!world&&!!value&&world.radius===value.radius;
      for(const tile of tiles){scene.remove(tile.mesh);tile.low.dispose();tile.detail?.dispose();}
      if(!keepCamera)clearTracking();
      tiles.length=0;objects.length=0;markers.length=0;pointers.clear();drawn=0;
      for(const mesh of animals)mesh.count=0;
      treeMesh.count=0;world=value;source=sources;
      if(!world)return;
      for(let face=0;face<6;face++)for(let j=0;j<FACE_CHUNKS;j++)for(let i=0;i<FACE_CHUNKS;i++){
        const low=geometry(face,i,j,LOW), mesh=new T.Mesh(low,terrainMaterial);
        tiles.push({face,i,j,normal:cube(face,-1+(i+.5)*2/FACE_CHUNKS,-1+(j+.5)*2/FACE_CHUNKS),mesh,low});
        scene.add(mesh);
      }
      if(!keepCamera){home();shown.copy(prefer);shownAltitude=altitude;}
      nextDetail=nextLife=nextDots=0;
    },
    draw(now:number){
      if(!world)return;
      const dt=Math.min(.1,Math.max(.016,(now-previous)/1000));previous=now;
      renderer.getSize(viewport);const aspect=viewport.x/Math.max(1,viewport.y);
      if(aspect!==camera.aspect){camera.aspect=aspect;camera.updateProjectionMatrix();}
      const track=objects.find(a=>a.id===tracking);
      if(track)focusPoint(track.point,altitude);
      const factor=1-Math.exp(-dt*8);
      shown.slerp(prefer,factor);shownAltitude+=(altitude-shownAltitude)*factor;
      const focus=up.clone().applyQuaternion(shown);
      const h=Math.max(WATER_LEVEL,world.coordinates(focus).height);
      center.copy(focus).multiplyScalar(world.radius+h);
      const close=1-T.MathUtils.smoothstep(shownAltitude,world.radius*.10,world.radius*.9);
      // 観察点の法線が上。遠景から地表の斜め視点へ連続的に切り替える。
      look.copy(center).multiplyScalar(close);
      camera.position.copy(center).addScaledVector(focus,shownAltitude).addScaledVector(forward.clone().applyQuaternion(shown),-shownAltitude*.65*close);
      if(close>.5){
        normal.copy(camera.position).normalize();
        const ground=Math.max(WATER_LEVEL,world.coordinates(normal).height)+world.radius+.7;
        if(camera.position.length()<ground)camera.position.copy(normal).multiplyScalar(ground);
      }
      camera.up.copy(forward).applyQuaternion(shown);camera.lookAt(look);
      camera.near=shownAltitude>world.radius?.7:.07;
      camera.far=world.radius*2+globeDistance()*2;camera.updateProjectionMatrix();
      if(now>=nextDetail){detail(focus);nextDetail=now+110;}
      const local=shownAltitude<world.radius*.58;
      if(now>=nextDots){rebuildDots();nextDots=now+1700;}
      dots.visible=!local;
      if(local){
        if(now>=nextLife){rebuildLife(focus);nextLife=now+420;}
        drawLife(now);
      }else{for(const mesh of animals)mesh.count=0;drawn=0;}
      treeMesh.visible=local;
      renderer.render(scene,camera);
    },
    home,observeRegion,drawn:()=>drawn,
    get following(){return typeof tracking==='number'?tracking:undefined;},
    follow
  };
}

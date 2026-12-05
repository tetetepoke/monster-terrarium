import { planetView } from './planet-view';
import type { Planet } from './planet';
import * as T from 'three';
import { terrain, random, preset, lobeKey, type Lobe, type Point, type Settings } from './world';
import { CASTLE_RADIUS, FENCE_RADIUS, FIELD_HALF, TOWN_RADIUS, MAX_CAVES, MAX_EGGS, MAX_NESTS, MAX_PLANTS, POPULATION_CAP, MAX_SETTLEMENTS, type Creature, type State } from './ecosystem';
/** 柵1周の杭の数。 */
const FENCE_POSTS=72;
/** 畑の畝の数と、1本の畝に植える作物の数。 */
const FIELD_ROWS=5, FIELD_COLS=5;
/** 道1本を地面に沿わせるための区切りの数と、資材置き場に積む見た目の上限。 */
const ROAD_PIECES=8, PILE=8;
import { environment, type Environment } from './environment';
import { plantBushes, precipitation } from './weather-view';
import { creatureView, setNightGlow } from './creatures';
import { bodySize } from './animal-shape';
import { humanHeight, humanStage } from './human-view';
import { makeRig } from './camera-rig';

import { markInfluence, type TerrainMark } from './weathering';
import { islandFogDensity, overviewWeight } from './weather-visibility';
import { fieldView } from './field-view';
import type { Field } from './field';
import { MAX_FRUIT, SNAG_TIME } from './nature';
import { formOf } from './species';
/** 家の大きさの基準：背丈1mの住人で、戸口がちょうど背丈くらいになる大きさ。 */
const HOUSE_HEIGHT_REF=.92;
import { archetype } from './bestiary';

export function makeScene(host:HTMLElement) {
  const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.45));
  renderer.outputColorSpace=T.SRGBColorSpace;
  host.append(renderer.domElement);
  const canvas=renderer.domElement;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(39,1,.065,250);
  const sky=new T.Color(0x779890);
  scene.background=sky;
  scene.fog=new T.FogExp2(0x789e91,.010);
  const hemisphere=new T.HemisphereLight(0xfff6cf,0x536b5e,2.05);
  const sun=new T.DirectionalLight(0xffe3ae,2.15);
  sun.position.set(-23,29,9);
  // 月明かり：夜だけ青白い光を太陽と反対側から当て、生き物の輪郭と足元を見分けられるようにする。
  const moon=new T.DirectionalLight(0xb8cdf0,0);
  moon.position.set(19,24,-14);
  scene.add(hemisphere,sun,moon);
  const backdrop=new T.Mesh(new T.PlaneGeometry(450,450),new T.MeshStandardMaterial({color:0x35594e,roughness:1}));
  backdrop.position.y=-4.25;backdrop.rotation.x=-Math.PI/2;scene.add(backdrop);
  const island=new T.Group();scene.add(island);
  // マスターモードの広いフィールド（P13-02）。通常モードでは使わない。
  const fields=fieldView(scene);
  /** 最後に見ていた地点（大規模世界で、見ているタイルを細かく計算するため）。 */
  const lastLook={x:0,z:0};
  let globe:ReturnType<typeof planetView>|undefined, planetActive=false;
  let fieldGround:{half:number;height(x:number,z:number):number;obstacles:typeof land.obstacles}|undefined, rimMesh:T.Mesh|undefined;
  let land=terrain(1,preset(0,1));
  let seed:number|undefined, config:Settings|undefined;
  type View=ReturnType<typeof creatureView>&{creature:Creature;leaving:boolean;lift:number;form:number|undefined};
  let animals=new Map<number,View>();
  let state:State|undefined;
  let water:T.ShaderMaterial|undefined;
  let swaying:T.MeshStandardMaterial[]=[];
  let contactShadows:T.InstancedMesh|undefined;
  let groundMaterial:T.MeshStandardMaterial|undefined, crownMaterial:T.MeshStandardMaterial|undefined;
  let bushes:ReturnType<typeof plantBushes>|undefined, weather:ReturnType<typeof precipitation>|undefined;
  let flash=0, lastPlants=0;
  let drawTrees:((list:(Point&{yaw:number;height:number;tint:number;growth?:number;dead?:number;burnt?:boolean})[],autumn?:number,snow?:number,elapsed?:number)=>void)|undefined, lake:T.Mesh|undefined, flood=0;
  let blaze:T.InstancedMesh|undefined, eggMesh:T.InstancedMesh|undefined;
  let nests:T.InstancedMesh|undefined, walls:T.InstancedMesh|undefined, roofs:T.InstancedMesh|undefined, fires:T.InstancedMesh|undefined;
  // 進化の段階ごとの住まい：枝の小屋・皮のテント・竪穴住居・高床の家・石とれんがの家。
  let doors:T.InstancedMesh|undefined, lodges:T.InstancedMesh|undefined, tents:T.InstancedMesh|undefined, thatch:T.InstancedMesh|undefined, pits:T.InstancedMesh|undefined,
    boxes:T.InstancedMesh|undefined, gables:T.InstancedMesh|undefined, stilts:T.InstancedMesh|undefined, bricks:T.InstancedMesh|undefined, tiles:T.InstancedMesh|undefined;
  // 畑（土・畝・作物・実った野菜）と城（石垣・白壁・屋根）。
  let soils:T.InstancedMesh|undefined, ridges:T.InstancedMesh|undefined, crops:T.InstancedMesh|undefined, veggies:T.InstancedMesh|undefined,
    stoneBase:T.InstancedMesh|undefined, castleWalls:T.InstancedMesh|undefined, castleRoofs:T.InstancedMesh|undefined;
  // 道と整地した家の土台、集落の資材置き場（丸太・石・藁束）。
  let fishMesh:T.InstancedMesh|undefined, lastTraceDraw=-1;
  // 獣道（踏み固められた土）と、分解されていく亡きがら（Phase 6・7）。
  let trails:T.InstancedMesh|undefined, remains:T.InstancedMesh|undefined;
  let roads:T.InstancedMesh|undefined, pads:T.InstancedMesh|undefined, logs:T.InstancedMesh|undefined, rubble:T.InstancedMesh|undefined, sheaves:T.InstancedMesh|undefined;
  let poles:T.InstancedMesh|undefined, flags:T.InstancedMesh|undefined, stones:T.InstancedMesh|undefined;
  let mounds:T.InstancedMesh|undefined, holes:T.InstancedMesh|undefined, roasts:T.InstancedMesh|undefined, posts:T.InstancedMesh|undefined, rails:T.InstancedMesh|undefined;
  const fireMaterial=new T.MeshBasicMaterial({color:0xffa24a});
  let nextFocus=0;
  const shadowMatrix=new T.Object3D();
  shadowMatrix.rotation.x=-Math.PI/2;
  const shadePixels=new Uint8Array(32*32*4);
  for(let y=0;y<32;y++)for(let x=0;x<32;x++){
    const d=Math.hypot((x-15.5)/15.5,(y-15.5)/15.5);
    shadePixels[(y*32+x)*4+3]=Math.round(105*Math.max(0,1-d)**1.4);
  }
  const shadowTexture=new T.DataTexture(shadePixels,32,32);
  shadowTexture.magFilter=T.LinearFilter;shadowTexture.needsUpdate=true;
  let preview=true, previewShift=1, lastTouch=performance.now();
  const pointOfInterest=new T.Vector3();
  // 視界をふさぐ手前の木や岩を半透明（網目状に間引く）にするための、視点と注視点。
  const occluder={eye:{value:new T.Vector3()},focus:{value:new T.Vector3()}};
  let fps=30, lastFrame=0, lastPaint=0, samples=0, sum=0, lost=false;
  let dimensions=[0,0];
  const resize=()=>{
    const w=host.clientWidth,h=host.clientHeight;
    if(!w||!h||w===dimensions[0]&&h===dimensions[1])return;
    dimensions=[w,h];renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
  };
  window.addEventListener('resize',resize);resize();
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;});
  canvas.addEventListener('webglcontextrestored',()=>{lost=false;lastPaint=0;});
  // 観察カメラ（camera-rig.ts）。動物の拾い上げと追尾の位置は、描画中のモデルから求める。
  const projected=new T.Vector3();
  let followListener:((name:number|undefined)=>void)|undefined;
  const rig=makeRig(canvas,camera,{
    ground:()=>fieldGround??land,
    pickCreature(x,y){
      const rect=canvas.getBoundingClientRect();
      let best:number|undefined, range=Infinity;
      for(const a of animals.values()){
        if(a.leaving)continue;
        const size=a.root.scale.x;
        projected.copy(a.root.position);projected.y+=size*.6;projected.project(camera);
        if(projected.z>1)continue;
        const px=rect.left+(projected.x+1)/2*rect.width, py=rect.top+(1-projected.y)/2*rect.height;
        // 画面上の大きさに応じた当たり判定（小さく見えても指で選べるよう最低28px）。
        const depth=camera.position.distanceTo(a.root.position);
        const radius=Math.max(28,size*.9/Math.max(.1,depth)*rect.height/(2*Math.tan(camera.fov*Math.PI/360)));
        const d=Math.hypot(px-x,py-y);
        if(d<radius&&d+depth*2<range){range=d+depth*2;best=a.creature.id;}
      }
      return best;
    },
    creatureAt(id){const a=animals.get(id);return a&&!a.leaving?a.root.position.clone():undefined;},
    onFollow(id){followListener?.(id);},
    onActivity(){lastTouch=performance.now();},
  });
  // 動作確認用（URLに ?camtest があるときだけ）：画面に見えている動物の位置を返す。
  if(location.search.includes('camtest'))(window as unknown as {__project:(x:number,y:number,z:number)=>number[]}).__project=(x,y,z)=>{
    const rect=canvas.getBoundingClientRect();projected.set(x,y,z).project(camera);
    return [rect.left+(projected.x+1)/2*rect.width,rect.top+(1-projected.y)/2*rect.height];
  };
  if(location.search.includes('camtest'))(window as unknown as {__animalScreen:()=>number[]|undefined}).__animalScreen=()=>{
    const rect=canvas.getBoundingClientRect();
    for(const a of [...animals.values()].sort((m,n)=>m.root.position.distanceTo(camera.position)-n.root.position.distanceTo(camera.position))){
      projected.copy(a.root.position);projected.y+=a.root.scale.x*.6;projected.project(camera);
      const x=rect.left+(projected.x+1)/2*rect.width, y=rect.top+(1-projected.y)/2*rect.height;
      if(projected.z<1&&x>40&&x<rect.width-40&&y>120&&y<rect.height-160)return [x,y];
    }
    return undefined;
  };
  function reset(){
    animals.forEach(a=>{island.remove(a.root);a.dispose();});animals.clear();state=undefined;contactShadows=undefined;
    const geometries=new Set<T.BufferGeometry>(), materials=new Set<T.Material>();
    island.traverse(o=>{
      if(o instanceof T.Mesh){geometries.add(o.geometry);materials.add(o.material as T.Material);}
      if(o instanceof T.InstancedMesh)o.dispose();
    });
    lastPlants=0;weather?.dispose();weather=undefined;bushes=undefined;nests=walls=roofs=doors=fishMesh=trails=remains=roads=pads=logs=rubble=sheaves=soils=ridges=crops=veggies=stoneBase=castleWalls=castleRoofs=lodges=tents=thatch=pits=boxes=gables=stilts=bricks=tiles=fires=blaze=eggMesh=poles=flags=stones=mounds=holes=roasts=posts=rails=undefined;drawTrees=undefined;lake=undefined;flood=0;groundMaterial=crownMaterial=undefined;
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());island.clear();swaying=[];
  }
  let treePine=(tint:number)=>tint<.53;
  let builtExtra=0, builtMarks:readonly TerrainMark[]|undefined, builtLobes='';
  function build(worldSeed:number,settings:Settings,extra=0,marks?:readonly TerrainMark[],lobes:readonly Lobe[]=[],reach?:number){
    const sameWorld=seed===worldSeed&&config&&JSON.stringify(config)===JSON.stringify(settings)&&builtExtra===extra&&builtLobes===lobeKey(lobes)+(reach??'');
    if(sameWorld&&builtMarks===marks)return land;
    seed=worldSeed;config={...settings};builtExtra=extra;builtMarks=marks;builtLobes=lobeKey(lobes)+(reach??'');reset();
    if(sameWorld)land.setMarks(marks??[]);
    else land=terrain(worldSeed,settings,extra,marks,lobes,reach);
    const rng=random(worldSeed^8129), r=land.half;
    const colors = [
      [0x53743d,0x9eac65,0x284e35], [0x84a46f,0xb8bf85,0x3a7767],
      [0xb98a50,0xe6b777,0x8f7348], [0xa6bbc3,0xe6eff2,0x537962],
      [0x4a403b,0x8c7562,0x754539], [0x3b7247,0x9cac60,0x185541],
      [0x6e914e,0xb5bf74,0x436645], [0x537a44,0x8d9d63,0x245c49],
      [0x666866,0x988e7c,0x535875], [0x646794,0xa4a6cc,0x385c8e],
      [0x598257,0xabb470,0x36665c],
    ];
    const [soil,grass,leaves]=colors[settings.biome===11?Math.floor(rng()*colors.length):settings.biome];
    const geo=new T.PlaneGeometry(r*2,r*2,100,100);
    geo.rotateX(-Math.PI/2);
    const pos=geo.attributes.position, rgb=[];
    const shade=new T.Color();
    const markColors={erosion:new T.Color(0x84643d),silt:new T.Color(0xc3a878),
      lava:new T.Color(0x54413b),char:new T.Color(0x3d342a)};
    for(let i=0;i<pos.count;i++){
      let x=pos.getX(i),z=pos.getZ(i);
      const u=x/r,v=z/r;
      x*=Math.sqrt(1-v*v/2);z*=Math.sqrt(1-u*u/2);
      // 開拓でいびつに広がった島：方角ごとの縁まで、円盤を引き伸ばす。
      const stretch=land.edgeAt(Math.atan2(z,x))/r;x*=stretch;z*=stretch;
      const h=land.height(x,z);
      pos.setXYZ(i,x,h,z);
      const ripple=Math.sin(x*.71+z*.48)*Math.cos(z*.86)+rng()*.28;
      if(h<.31)shade.set(h<-.3?0x4b796a:0xa9ab76);
      else shade.set(soil).lerp(new T.Color(grass),T.MathUtils.clamp(.32+ripple*.23+(h-1)*.063,0,1));
      for(const mark of marks??[])shade.lerp(markColors[mark.kind],markInfluence(mark,x,z)*.9);
      rgb.push(shade.r,shade.g,shade.b);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));geo.computeVertexNormals();
    groundMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide});
    // Blend snow on exposed patches instead of brightening the entire island uniformly.
    const snow={value:0};groundMaterial.userData.snow=snow;
    groundMaterial.onBeforeCompile=shader=>{
      shader.uniforms.landscapeSnow=snow;
      shader.vertexShader='varying vec3 snowPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nsnowPosition=position;');
      shader.fragmentShader='uniform float landscapeSnow; varying vec3 snowPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        float snowPattern=.50+.25*sin(snowPosition.x*1.4+snowPosition.z*.7)+.19*cos(snowPosition.z*1.92-snowPosition.x*.33);
        float dry=smoothstep(-.02,.55,snowPosition.y);
        float cover=smoothstep(.12,.70,landscapeSnow*1.32-snowPattern*.38)*dry;
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.86,.91),cover*.88);
      `);
    };
    island.add(new T.Mesh(geo,groundMaterial));
    const sides=[], count=360;
    for(let i=0;i<count;i++){
      const a=i/count*Math.PI*2,b=(i+1)/count*Math.PI*2;
      const ra=land.edgeAt(a), rb=land.edgeAt(b);
      const x=Math.cos(a)*ra,z=Math.sin(a)*ra,X=Math.cos(b)*rb,Z=Math.sin(b)*rb;
      const h=land.height(x,z),H=land.height(X,Z);
      sides.push(x,h,z,X,H,Z,x*.96,-4,z*.96,X,H,Z,X*.96,-4,Z*.96,x*.96,-4,z*.96);
    }
    const rim=new T.BufferGeometry();rim.setAttribute('position',new T.Float32BufferAttribute(sides,3));rim.computeVertexNormals();
    const rimColors=[];
    for(let i=0;i<sides.length;i+=3){
      shade.set(sides[i+1]<-1?0x50473b:0x746650).multiplyScalar(.87+.13*Math.sin(sides[i]*2+sides[i+2]));
      rimColors.push(shade.r,shade.g,shade.b);
    }
    rim.setAttribute('color',new T.Float32BufferAttribute(rimColors,3));
    rimMesh=new T.Mesh(rim,new T.MeshStandardMaterial({vertexColors:true,roughness:1,side:T.DoubleSide}));rimMesh.visible=!fields.field;
    island.add(rimMesh);
    water=new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{time:{value:0},light:{value:1},level:{value:0},shore:{value:r}},
      vertexShader:`varying vec3 point;
        void main(){vec4 w=modelMatrix*vec4(position,1.);point=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
      fragmentShader:`varying vec3 point; uniform float time, light, shore, level;
        void main(){
          float fade=1.-smoothstep(shore-.2,shore,length(point.xz));
          if(fade<.01)discard;
          float a=sin(point.x*1.6+point.z*2.8+time*1.23);
          float b=sin(point.x*2.9-point.z*1.9-time*.88);
          vec3 normal=normalize(vec3(a*.1,1.,b*.12));
          vec3 dir=normalize(cameraPosition-point);
          float fres=pow(1.-abs(dot(dir,normal)),3.);
          vec3 col=mix(vec3(.075,.43,.38),vec3(.51,.73,.64),fres);
          float glimmer=pow(max(0.,dot(reflect(-normalize(vec3(-.5,.8,.5)),normal),dir)),14.);
          float rings=pow(max(0.,a*b),6.);
          col=(col+glimmer*.30+rings*.12)*(.36+light*.64);
          gl_FragColor=vec4(col,(.57+fres*.37)*fade);
        }`
    });
    const lakeShape=new T.CircleGeometry(r,240);
    {const p=lakeShape.attributes.position;for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),d=Math.hypot(x,y);if(d<1e-6)continue;const s=land.edgeAt(Math.atan2(-y,x))/r;p.setXY(i,x*s,y*s);}}
    const lakeMesh=new T.Mesh(lakeShape,water);
    lakeMesh.rotation.x=-Math.PI/2;lakeMesh.position.y=0;lakeMesh.renderOrder=2;island.add(lakeMesh);

    type Instance={x:number;y:number;z:number;sx:number;sy:number;sz:number;yaw:number;color:T.Color};
    const trunk:Instance[]=[], crown:Instance[]=[], rock:Instance[]=[], reeds:Instance[]=[], blooms:Instance[]=[], roots:Instance[]=[];
    const push=(array:Instance[],x:number,y:number,z:number,sx:number,sy:number,sz:number,yaw:number,color:T.ColorRepresentation)=>{
      array.push({x,y,z,sx,sy,sz,yaw,color:new T.Color(color)});
    };
    for(const f of land.features){
      const {x,z,yaw,height:h,tint}=f, y=land.height(x,z);
      if(f.type==='tree'){
        // 木は段階6から生態系が育て・枯らすため、下の treeLayer で描く。
      }else if(f.type==='rock'){
        push(rock,x,y+h*.13,z,f.radius,h*.65,f.radius*.82,yaw,new T.Color(0x748279).lerp(new T.Color(0xadb296),tint*.62));
      }else{
        for(let j=0;j<3;j++){
          const offset=(j-1)*.14;
          push(reeds,x+offset,y+h*.32,z+Math.sin(yaw)*offset,.059,h*(.7+j*.12),.075,yaw+j,new T.Color(leaves).lerp(new T.Color(grass),.33+tint*.54));
        }
        if(f.type==='flower')push(blooms,x+.12,y+h*.69,z,.12,.12,.12,yaw,tint>.54?0xddbb63:tint>.25?0xe2d9ac:0xd5937e);
      }
    }
    function instances(data:Instance[],geometry:T.BufferGeometry,sway=0,capacity=data.length,occludes=false){
      const mat=new T.MeshStandardMaterial({roughness:1,flatShading:true});
      const time={value:0};
      if(sway){mat.userData.time=time;swaying.push(mat);}
      if(sway||occludes){
        mat.customProgramCacheKey=()=>`${sway}|${occludes}`;
        mat.onBeforeCompile=shader=>{
          if(sway){
            shader.uniforms.breeze=time;
            shader.vertexShader='uniform float breeze;\n'+shader.vertexShader.replace('#include <begin_vertex>',
              `#include <begin_vertex>
               transformed.x += sin(breeze*1.5+instanceMatrix[3].x*.7+instanceMatrix[3].z*.39)*${sway.toFixed(3)}*(position.y+.5);`);
          }
          if(occludes){
            // 視点と注視点を結ぶ線の近くにある部分は、網目状に間引いて半透明に見せる（並べ替え不要で軽い）。
            shader.uniforms.occEye=occluder.eye;shader.uniforms.occFocus=occluder.focus;
            shader.vertexShader='varying vec3 vOccWorld;\n'+shader.vertexShader.replace('#include <project_vertex>',
              `#include <project_vertex>
               vOccWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`);
            shader.fragmentShader='varying vec3 vOccWorld;\nuniform vec3 occEye;\nuniform vec3 occFocus;\n'+shader.fragmentShader.replace('#include <clipping_planes_fragment>',
              `#include <clipping_planes_fragment>
               {
                 vec3 seg=occFocus-occEye; float len=length(seg);
                 float t=clamp(dot(vOccWorld-occEye,seg)/max(len*len,1e-4),0.,1.);
                 float gap=length(occEye+seg*t-vOccWorld);
                 float radius=.35+len*.06;
                 if(t>.02&&t<.9&&gap<radius){
                   float fade=(1.-smoothstep(radius*.55,radius,gap))*smoothstep(.02,.12,t)*(1.-smoothstep(.75,.9,t));
                   vec2 cell=floor(gl_FragCoord.xy);
                   float dither=fract(52.9829189*fract(dot(cell,vec2(.06711056,.00583715))));
                   if(dither<fade*.8)discard;
                 }
               }`);
          }
        };
      }
      const im=new T.InstancedMesh(geometry,mat,Math.max(1,capacity)), dummy=new T.Object3D();
      im.count=data.length;
      data.forEach((v,i)=>{
        dummy.position.set(v.x,v.y,v.z);dummy.scale.set(v.sx,v.sy,v.sz);dummy.rotation.set(0,v.yaw,0);
        dummy.updateMatrix();im.setMatrixAt(i,dummy.matrix);im.setColorAt(i,v.color);
      });
      island.add(im);lastInstanced=im;
      return mat;
    }
    let lastInstanced:T.InstancedMesh|undefined;
    // 木：育ち具合・枯れ・焼けを反映して描き直せるよう、上限ぶんの枠を確保する。
    const treeCount=land.features.filter(f=>f.type==='tree').length, treeCap=Math.round(treeCount*1.3)+16;
    const pine=(tint:number)=>settings.biome===1||settings.biome===3||tint<.53;
    treePine=pine;
    const leafColor=(tint:number,j:number)=>new T.Color(leaves).lerp(new T.Color(grass),.12+j*.13+tint*.20);
    const snag=new T.Color(0x7a6d5c), charred=new T.Color(0x2a2522), bark=new T.Color(0x6a543a);
    instances([],new T.CylinderGeometry(.63,1,1,7),0,treeCap,true);const trunkMesh=lastInstanced!;
    crownMaterial=instances([],settings.biome===3?new T.ConeGeometry(1,1,8):new T.IcosahedronGeometry(1,1),.045,treeCap*3,true);const crownMesh=lastInstanced!;
    const treeShadows=new T.InstancedMesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false}),treeCap);
    treeShadows.renderOrder=1;island.add(treeShadows);
    for(const m of [trunkMesh,crownMesh,treeShadows])m.frustumCulled=false;
    type TreeLook=Point&{yaw:number;height:number;tint:number;growth?:number;dead?:number;burnt?:boolean;fruit?:number};
    // 木の実（赤い実）：葉の茂みの外側に、実っている数だけ描く。
    const fruitMesh=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({color:0xd8402a,roughness:.45}),treeCap*MAX_FRUIT);
    fruitMesh.count=0;fruitMesh.frustumCulled=false;island.add(fruitMesh);
    const ochre=new T.Color(0xdaa153), scarlet=new T.Color(0xb34e30), frost=new T.Color(0xe6f4fa);
    drawTrees=(list:TreeLook[],autumn=0,snow=0,elapsed=0)=>{
      const dummy=new T.Object3D();let n=0,k=0,f=0;
      for(const t of list.slice(0,treeCap)){
        const h=t.height*(.18+.82*(t.growth??1)), y=land.height(t.x,t.z);
        shadowMatrix.position.set(t.x,y+.10,t.z);shadowMatrix.scale.set(1+h*.24,1+h*.24,1);shadowMatrix.updateMatrix();treeShadows.setMatrixAt(n,shadowMatrix.matrix);
        const fall=t.dead===undefined?0:T.MathUtils.smoothstep(elapsed-t.dead,SNAG_TIME*.78,SNAG_TIME);
        const lean=fall*Math.PI*.48, fallX=Math.sin(t.yaw)*Math.sin(lean), fallZ=Math.cos(t.yaw)*Math.sin(lean);
        dummy.position.set(t.x+fallX*h*.30,y+Math.cos(lean)*h*.30,t.z+fallZ*h*.30);
        dummy.scale.set(.22+h*.029,h*.68,.22+h*.029);
        dummy.rotation.set(lean,t.yaw,0,'YXZ');dummy.updateMatrix();
        trunkMesh.setMatrixAt(n,dummy.matrix);trunkMesh.setColorAt(n,t.burnt?charred:t.dead!==undefined?snag:bark);n++;
        if(t.dead!==undefined)continue;
        for(let j=0;j<3;j++){
          const evergreen=pine(t.tint);
          const color=leafColor(t.tint,j);
          const turn=evergreen?0:T.MathUtils.smoothstep(autumn,.04+t.tint*.18,.43+t.tint*.23);
          color.lerp(t.tint>.78?scarlet:ochre,turn*.92).lerp(frost,snow*(.18+j*.16));
          const w=h*(.245-j*.056)*(1-turn*.16);
          dummy.position.set(t.x+Math.sin(t.yaw)*j*.07,y+h*(.50+j*.19),t.z);dummy.scale.set(w,pine(t.tint)?h*.52:h*.32,w);dummy.rotation.set(0,t.yaw+j,0);dummy.updateMatrix();
          crownMesh.setMatrixAt(k,dummy.matrix);crownMesh.setColorAt(k,color);k++;
        }
        const ripe=Math.floor(t.fruit??0);
        if(ripe>0&&!pine(t.tint))for(let j=0;j<ripe;j++){
          const a=t.yaw*3+j*Math.PI*.5+.4, w=h*.2;
          dummy.position.set(t.x+Math.cos(a)*w*.92,y+h*(.62+(j%2)*.14),t.z+Math.sin(a)*w*.92);dummy.scale.setScalar(.09+h*.006);dummy.rotation.set(0,0,0);dummy.updateMatrix();
          fruitMesh.setMatrixAt(f++,dummy.matrix);
        }
      }
      trunkMesh.count=treeShadows.count=n;crownMesh.count=k;fruitMesh.count=f;fruitMesh.instanceMatrix.needsUpdate=true;
      for(const m of [trunkMesh,crownMesh,treeShadows]){m.instanceMatrix.needsUpdate=true;if(m.instanceColor)m.instanceColor.needsUpdate=true;}
    };
    drawTrees(land.features.filter(f=>f.type==='tree'));
    lake=lakeMesh;
    instances(rock,new T.DodecahedronGeometry(1,0),0,rock.length,true);
    instances(reeds,new T.ConeGeometry(1,1,4),.58);
    instances(blooms,new T.IcosahedronGeometry(1,0),.25);
    const groundShadows=new T.InstancedMesh(new T.PlaneGeometry(2,2),
      new T.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false}),roots.length);
    roots.forEach((v,i)=>{
      shadowMatrix.position.set(v.x,v.y,v.z);shadowMatrix.scale.set(v.sx,v.sy,1);
      shadowMatrix.updateMatrix();groundShadows.setMatrixAt(i,shadowMatrix.matrix);
    });
    groundShadows.renderOrder=1;island.add(groundShadows);
    bushes=plantBushes(MAX_PLANTS);island.add(bushes.mesh);
    weather=precipitation(r);island.add(weather.points);
    // 巣：小枝を丸く組んだ輪。強さ（使われ具合）で大きさが変わる。
    nests=new T.InstancedMesh(new T.TorusGeometry(1,.38,5,12),new T.MeshStandardMaterial({color:0x7a5a38,roughness:1,flatShading:true}),MAX_NESTS);
    nests.count=0;nests.frustumCulled=false;island.add(nests);
    // 住居（丸い壁と円錐の屋根）と、集落の中心のたき火。
    walls=new T.InstancedMesh(new T.CylinderGeometry(1,1.08,1,9),new T.MeshStandardMaterial({color:0x9c7d58,roughness:1,flatShading:true}),MAX_NESTS);
    roofs=new T.InstancedMesh(new T.ConeGeometry(1,1,9),new T.MeshStandardMaterial({color:0x8a6a3e,roughness:1,flatShading:true}),MAX_NESTS);
    const rough=(color:number)=>new T.MeshStandardMaterial({color,roughness:1,flatShading:true});
    // 切妻屋根：三角柱（横に寝かせた3角の円柱）。
    // 切妻屋根：幅1・高さ.5・奥行き1の三角柱（底が原点の高さ）。
    const ridge=new T.Shape([new T.Vector2(-.5,0),new T.Vector2(.5,0),new T.Vector2(0,.5)]);
    const gableGeo=new T.ExtrudeGeometry(ridge,{depth:1,bevelEnabled:false});gableGeo.translate(0,0,-.5);
    lodges=new T.InstancedMesh(new T.ConeGeometry(1,1,5,1,true),new T.MeshStandardMaterial({color:0x6e5434,roughness:1,flatShading:true,side:T.DoubleSide}),MAX_NESTS);
    tents=new T.InstancedMesh(new T.ConeGeometry(1,1,7),rough(0xc9a477),MAX_NESTS);
    doors=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0x1a120c}),MAX_NESTS);
    thatch=new T.InstancedMesh(new T.ConeGeometry(1,1,10),rough(0xb59a5a),MAX_NESTS);
    pits=new T.InstancedMesh(new T.CylinderGeometry(1,1.04,1,10),rough(0x6a5038),MAX_NESTS);
    boxes=new T.InstancedMesh(new T.BoxGeometry(1,1,1),rough(0xa98a5e),MAX_NESTS);
    gables=new T.InstancedMesh(gableGeo,rough(0xa58f55),MAX_NESTS*2);
    stilts=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,5),rough(0x5e4630),MAX_NESTS*4);
    bricks=new T.InstancedMesh(new T.BoxGeometry(1,1,1),rough(0xd8c6a2),MAX_NESTS*2);
    tiles=new T.InstancedMesh(gableGeo,rough(0xa04a32),MAX_NESTS*2);
    for(const m of [doors,lodges,tents,thatch,pits,boxes,gables,stilts,bricks,tiles]){m.count=0;m.frustumCulled=false;island.add(m);}
    soils=new T.InstancedMesh(new T.BoxGeometry(1,1,1),rough(0x6b4a2e),MAX_SETTLEMENTS);
    ridges=new T.InstancedMesh(new T.BoxGeometry(1,1,1),rough(0x5a3c24),MAX_SETTLEMENTS*FIELD_ROWS);
    crops=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),rough(0x5fae45),MAX_SETTLEMENTS*FIELD_ROWS*FIELD_COLS);
    veggies=new T.InstancedMesh(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.6}),MAX_SETTLEMENTS*FIELD_ROWS*FIELD_COLS);
    // 城の石垣：上がすぼまった四角い台（4角の円柱を45度回したもの）。屋根は4角の円錐。
    const frustum=new T.CylinderGeometry(.82,1,1,4);frustum.rotateY(Math.PI/4);
    const pyramid=new T.ConeGeometry(1,1,4);pyramid.rotateY(Math.PI/4);
    stoneBase=new T.InstancedMesh(frustum,rough(0x8f8a80),MAX_SETTLEMENTS);
    castleWalls=new T.InstancedMesh(new T.BoxGeometry(1,1,1),rough(0xf1ede4),MAX_SETTLEMENTS*3);
    castleRoofs=new T.InstancedMesh(pyramid,rough(0x3d4a5c),MAX_SETTLEMENTS*3);
    for(const m of [soils,ridges,crops,veggies,stoneBase,castleWalls,castleRoofs]){m.count=0;m.frustumCulled=false;island.add(m);}
    roads=new T.InstancedMesh(new T.BoxGeometry(1,1,1),rough(0x9b8463),MAX_SETTLEMENTS*MAX_NESTS*ROAD_PIECES);
    pads=new T.InstancedMesh(new T.CylinderGeometry(1,1.06,1,14),rough(0x8c7656),MAX_NESTS);
    const log=new T.CylinderGeometry(1,1,1,7);log.rotateZ(Math.PI/2);
    logs=new T.InstancedMesh(log,rough(0x7a5634),MAX_SETTLEMENTS*PILE);
    rubble=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),rough(0x9a958b),MAX_SETTLEMENTS*PILE);
    sheaves=new T.InstancedMesh(new T.CylinderGeometry(.8,1,1,7),rough(0xd8bf6a),MAX_SETTLEMENTS*PILE);
    for(const m of [roads,pads,logs,rubble,sheaves]){m.count=0;m.frustumCulled=false;island.add(m);}
    // 水辺の魚の群れ：水面の少し下を、輪を描いて泳ぐ小さな魚。
    const fishBody=new T.SphereGeometry(1,7,5);fishBody.scale(.35,.22,1);
    fishMesh=new T.InstancedMesh(fishBody,new T.MeshStandardMaterial({color:0xd8823a,roughness:.5}),8*4);
    fishMesh.count=0;fishMesh.frustumCulled=false;fishMesh.renderOrder=1;island.add(fishMesh);
    trails=new T.InstancedMesh(new T.CircleGeometry(1,8),new T.MeshStandardMaterial({color:0x8a7656,roughness:1,transparent:true,opacity:.55,depthWrite:false}),1600);
    trails.count=0;trails.frustumCulled=false;trails.renderOrder=1;island.add(trails);
    remains=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({color:0x7d6a5a,roughness:1,flatShading:true}),40);
    remains.count=0;remains.frustumCulled=false;island.add(remains);

    fires=new T.InstancedMesh(new T.ConeGeometry(1,1,6),fireMaterial,MAX_SETTLEMENTS);
    // 集落の文化（段階9）：飾りの色の旗、風習が「旗」なら旗を増やし、「石の輪」なら火を石で囲む。
    poles=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,5),new T.MeshStandardMaterial({color:0x6b5032,roughness:1}),MAX_SETTLEMENTS*4);
    flags=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial({roughness:.8,side:T.DoubleSide}),MAX_SETTLEMENTS*4);
    stones=new T.InstancedMesh(new T.DodecahedronGeometry(1,0),new T.MeshStandardMaterial({color:0x8d8a80,roughness:1,flatShading:true}),MAX_SETTLEMENTS*8);
    // 洞穴（段階10）：斜面の土の盛り上がりと、暗い入口。たき火の上で焼かれる肉。
    mounds=new T.InstancedMesh(new T.SphereGeometry(1,10,6,0,Math.PI*2,0,Math.PI/2),new T.MeshStandardMaterial({color:0x6e5a43,roughness:1,flatShading:true}),MAX_CAVES);
    holes=new T.InstancedMesh(new T.CircleGeometry(1,12,0,Math.PI),new T.MeshBasicMaterial({color:0x0d0b09,side:T.DoubleSide}),MAX_CAVES);
    roasts=new T.InstancedMesh(new T.SphereGeometry(1,8,6),new T.MeshStandardMaterial({color:0x8a3f22,roughness:.7}),MAX_SETTLEMENTS);
    const fenceWood=new T.MeshStandardMaterial({color:0x7a5a38,roughness:1,flatShading:true});
    posts=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,5),fenceWood,MAX_SETTLEMENTS*FENCE_POSTS);
    rails=new T.InstancedMesh(new T.BoxGeometry(1,1,1),fenceWood,MAX_SETTLEMENTS*FENCE_POSTS*2);
    for(const m of [walls,roofs,fires,poles,flags,stones,mounds,holes,roasts,posts,rails]){m.count=0;m.frustumCulled=false;island.add(m);}
    // 災害の炎（噴火口・山火事）。
    blaze=new T.InstancedMesh(new T.ConeGeometry(1,1,6),fireMaterial,24);blaze.count=0;blaze.frustumCulled=false;island.add(blaze);
    // 卵：親の毛色を淡くした楕円。
    eggMesh=new T.InstancedMesh(new T.SphereGeometry(1,10,8),new T.MeshStandardMaterial({roughness:.6}),MAX_EGGS);eggMesh.count=0;eggMesh.frustumCulled=false;island.add(eggMesh);
    lastPlants=0;
    return land;
  }
  function observe(next:State){
    state=next;sync();
    // 出生と死亡で個体数が変わるため、影は上限ぶん確保して表示数だけを切り替える。
    contactShadows=new T.InstancedMesh(new T.PlaneGeometry(2,2),
      new T.MeshBasicMaterial({map:shadowTexture,transparent:true,depthWrite:false}),POPULATION_CAP+32);
    contactShadows.count=0;
    contactShadows.frustumCulled=false;contactShadows.renderOrder=1;island.add(contactShadows);
  }
  /** 生態系の個体一覧と描画中のモデルを突き合わせる。新しい個体は追加し、いなくなった個体は消えていく状態にする。 */
  let drawnAnimals=0;
  function sync(){
    if(!state)return;
    const alive=new Set<number>();
    for(const c of state.creatures){
      alive.add(c.id);
      const known=animals.get(c.id);
      if(known&&known.form===c.genes.form){known.creature=c;continue;}
      if(known){island.remove(known.root);known.dispose();}
      const view=Object.assign(creatureView(c),{creature:c,leaving:false,lift:0,form:c.genes.form});
      view.root.position.set(c.x,land.height(c.x,c.z),c.z);view.root.rotation.y=c.angle;
      animals.set(c.id,view);island.add(view.root);
    }
    for(const view of animals.values())if(!alive.has(view.creature.id))view.leaving=true;
  }
  const moonSky=new T.Color(0xc4d4f2), moonGround=new T.Color(0x4a5a72);
  const noon=new T.Color(0x89aaa1), night=new T.Color(0x182c33), dusk=new T.Color(0x947c65), storm=new T.Color(0x5d6866), lightning=new T.Color(0xdfe6f2), ember=new T.Color(0x7a3b26);
  let meteor:ReturnType<typeof makeMeteor>|undefined;
  function clearMeteor(){
    if(!meteor)return;
    scene.remove(meteor.group);
    meteor.dispose();
    meteor=undefined;
  }
  function startMeteor(){
    clearMeteor();
    meteor=makeMeteor(land.half,Math.max(flood,land.height(0,0)));
    scene.add(meteor.group);
  }
  function draw(now:number,light:number,fall=0,impact=0){
    if(lost||now-lastPaint<1000/fps-1)return;
    const gap=now-lastPaint;lastPaint=now;
    if(gap<120){sum+=gap;samples++;}
    if(samples>=45){
      if(sum/samples>1000/fps*1.27&&fps>18){
        fps-=6;renderer.setPixelRatio(Math.max(.8,renderer.getPixelRatio()*.83));renderer.setSize(dimensions[0],dimensions[1],false);
      }
      samples=0;sum=0;
    }
    const dt=Math.min(.1,(now-lastFrame)/1000);lastFrame=now;
    if(planetActive&&globe){globe.draw(now);return true;}
    // 巡回：しばらく触れずにいると、ゆっくり回りながら、生まれたばかりの個体や動いている個体を順に見に行く。
    const cruising=now-lastTouch>45000&&!preview&&rig.following===undefined;
    if(cruising){
      rig.drift(dt);
      if(now>nextFocus&&state){
        const newest=state.creatures.reduce<Creature|undefined>((m,c)=>c.age<20&&(!m||c.id>m.id)?c:m,undefined);
        const interesting=newest??state.creatures.find(c=>c.moving&&(c.action==='court'||c.action==='hunt'||c.action==='play'));
        if(interesting)rig.flyTo(new T.Vector3(interesting.x,land.height(interesting.x,interesting.z),interesting.z),false);
        nextFocus=now+25000;
      }
    }else nextFocus=now+12000;
    const r=land.half;
    previewShift+=((preview?1:0)-previewShift)*Math.min(1,dt*4);
    const look=rig.update(dt,previewShift);
    lastLook.x=look.x;lastLook.z=look.z;
    if(fields.field){
      const away=camera.position.distanceTo(look);
      fields.update(look,away,now);
      const far=Math.max(250,Math.min(4000,away*4+300));
      if(Math.abs(camera.far-far)>20){camera.far=far;camera.updateProjectionMatrix();}
    }
    occluder.eye.value.copy(camera.position);occluder.focus.value.copy(look);
    if(meteor){
      camera.position.set(r*.8,r*1.18,r*(camera.aspect<1?3.9:2.95));
      pointOfInterest.set(0,r*(.50-.43*fall),0);
      camera.lookAt(pointOfInterest);
      meteor.render(fall,impact);
    }
    // 季節と天候。世界を観察中だけ反映し、創造前のプレビューは晴れの見た目にする。
    const env:Environment|undefined=state&&config&&seed!==undefined?environment(seed,config,state.elapsed):undefined;
    const distanceFromIsland=camera.position.length();
    const overview=overviewWeight(distanceFromIsland,r);
    const cloud=env?Math.min(1,(env.weather==='cloudy'?env.intensity*.55:0)+env.rain*.8+env.snow*.45+env.fog*.5+env.storm*.3):0;
    if(env&&env.storm>.3&&Math.random()<dt*.22*env.storm)flash=1;
    flash*=Math.exp(-dt*8);
    const shadeCloud=cloud*(1-overview*.30);
    const lit=light*(1-shadeCloud*.38);
    const disaster=state?.disaster??null;
    const heat=disaster&&disaster.kind!=='flood'?Math.min(1,(state!.elapsed-disaster.started)/30,(disaster.until-state!.elapsed)/30):0;
    sky.copy(night).lerp(dusk,Math.min(lit*2.8,1)).lerp(noon,lit).lerp(storm,cloud*.45).lerp(lightning,flash*.6)
      .lerp(ember,heat*(disaster?.kind==='eruption'?.55:.22));
    const fog=scene.fog as T.FogExp2;
    fog.color.copy(sky);fog.density=islandFogDensity(distanceFromIsland,r,env)*(fields.field?.35:1);
    // 夜の深さ（0〜1）。月明かりは雲で弱まる。
    const dark=Math.max(0,1-light*1.6);
    moon.intensity=dark*1.25*(1-shadeCloud*.5);
    hemisphere.color.set(0xfff6cf).lerp(moonSky,dark*.7);
    hemisphere.groundColor.set(0x536b5e).lerp(moonGround,dark*.6);
    hemisphere.intensity=.61+dark*.42+lit*1.45+flash*2.2+(meteor?Math.sin(impact*Math.PI)*1.45:0);sun.intensity=(.21+lit*1.88)*(1-shadeCloud*.55);
    setNightGlow(dark*(1-cloud*.4));
    sun.color.setRGB(1,.65+lit*.28,.45+lit*.45);
    if(water){water.uniforms.time.value=now*.001;water.uniforms.light.value=lit;}
    if(env){
      const settledSnow=Math.max(env.snowCover*.50,state?.packedSnow??0);
      if(groundMaterial)groundMaterial.userData.snow.value=settledSnow;
      if(crownMaterial)crownMaterial.emissive.setScalar(settledSnow*.07*lit);
      if(bushes&&state&&now-lastPlants>400){
        lastPlants=now;bushes.update(state.food,land.height,env);
        if(state.trees&&drawTrees)drawTrees(state.trees,env.autumn,settledSnow,state.elapsed);
        if(eggMesh){
          const list=(state.eggs??[]).slice(0,MAX_EGGS), dummy=new T.Object3D(), tint=new T.Color();
          list.forEach((e,i)=>{
            dummy.position.set(e.x,land.height(e.x,e.z)+.1,e.z);dummy.scale.set(.09,.12,.09);dummy.rotation.set(0,e.id,0);dummy.updateMatrix();
            eggMesh!.setMatrixAt(i,dummy.matrix);eggMesh!.setColorAt(i,tint.setHSL(e.genes.hue,.25,.82-(1-e.warmth)*.25));
          });
          eggMesh.count=list.length;eggMesh.instanceMatrix.needsUpdate=true;if(eggMesh.instanceColor)eggMesh.instanceColor.needsUpdate=true;
        }
        if(nests&&walls&&roofs&&doors&&lodges&&tents&&thatch&&pits&&boxes&&gables&&stilts&&bricks&&tiles){
          const list=state.nests.slice(0,MAX_NESTS);
          // 巣の持ち主の種族の進化の段階（図鑑の型）。型のない昔の系統は0（これまでの丸い小屋）。
          const stageOf=new Map<number,number>(), D=doors, P=pads!;
          // 住人の体の大きさ（種族ごとの平均）。家は住人が中に入れる大きさにする。
          const sizeOf=new Map<number,{sum:number;n:number}>();
          // 人間の系統は描かれる背丈（m）、ほかの生き物は体の大きさから背丈のめやすを出す。
          for(const cr of state.creatures){
            const stage=humanStage(cr.genes), tall=stage?humanHeight(stage,cr.genes.size):bodySize(cr.genes)*1.1;
            const e=sizeOf.get(cr.species)??{sum:0,n:0};e.sum+=tall;e.n++;sizeOf.set(cr.species,e);
          }
          const fit=(id:number)=>{const e=sizeOf.get(id);return e?Math.max(.7,Math.min(2.4,e.sum/e.n/HOUSE_HEIGHT_REF)):1.8;};
          for(const sp of [...(state.speciesArchive??[]),...state.species])stageOf.set(sp.id,archetype(formOf(sp.key))?.primate??0);
          const c={n1:0,n2:0,lodge:0,tent:0,thatch:0,pit:0,box:0,gable:0,stilt:0,brick:0,tile:0,door:0,pad:0};
          const hut=new T.Object3D();
          const put=(mesh:T.InstancedMesh,key:keyof typeof c,x:number,y:number,z:number,sx:number,sy:number,sz:number,turn:number)=>{
            hut.position.set(x,y,z);hut.scale.set(sx,sy,sz);hut.rotation.set(0,turn,0);hut.updateMatrix();mesh.setMatrixAt(c[key]++,hut.matrix);
          };
          for(const n of list){
            const y=land.height(n.x,n.z), level=n.level??1, stage=stageOf.get(n.species)??0, turn=n.id*1.7;
            if(level<2&&stage===3){
              // 原人の寝床：枝を立てかけただけの小さな小屋（洞穴がないときの雨よけ）。
              const k=.55+.25*Math.sqrt(Math.max(0,n.strength));put(lodges,'lodge',n.x,y+.4*k,n.z,.6*k,.8*k,.6*k,turn);
              continue;
            }
            if(level<2){
              const s=.32+.18*Math.sqrt(Math.max(0,n.strength));
              shadowMatrix.position.set(n.x,y+.06,n.z);shadowMatrix.scale.set(s,s,s*.6);
              shadowMatrix.updateMatrix();nests.setMatrixAt(c.n1++,shadowMatrix.matrix);
              continue;
            }
            const big=level>=3;
            // 段階13：家は人が中に入れる大きさ（これまでの約2.3倍）。形は家の中心からの位置で決め、まとめて大きくする。
            const K=(big?2.2:2.4)*fit(n.species), cs=Math.cos(turn), sn=Math.sin(turn);
            // 朽ちかけた家（誰も住まなくなって時間がたった家）は、低く崩れて見える。
            const ruin=Math.max(0,Math.min(1,(.5-n.strength)/.5)), sag=1-ruin*.55;
            const L=(mesh:T.InstancedMesh,key:keyof typeof c,lx:number,ly:number,lz:number,sx:number,sy:number,sz:number)=>{
              const x=n.x+(cs*lx+sn*lz)*K, z=n.z+(-sn*lx+cs*lz)*K;
              put(mesh,key,x,y+ly*K*sag,z,sx*K*(1+ruin*.1),sy*K*sag,sz*K*(1+ruin*.1),turn);
            };
            // 整地した土台：家の下の平らな土の円。
            {const pr=(big?1.05:.72)*K;hut.position.set(n.x,y+.03,n.z);hut.scale.set(pr,.08,pr);hut.rotation.set(0,0,0);hut.updateMatrix();P.setMatrixAt(c.pad++,hut.matrix);}
            // 入口：家の正面の暗い戸口。
            const door=(lz:number,w:number,h:number,ly=0)=>L(D,'door',0,ly+h/2,lz+.012,w,h,.02);
            if(stage===0){
              // 型のない昔の系統：丸い壁と円錐の屋根。壁と屋根は同じ番号を使う。
              if(big){L(walls,'n2',0,.42,0,.86,.84,.86);c.n2--;L(roofs,'n2',0,1.22,0,1.12,.78,1.12);door(.86,.26,.5);}
              else{L(walls,'n2',0,.28,0,.5,.56,.5);c.n2--;L(roofs,'n2',0,.82,0,.66,.55,.66);door(.5,.2,.4);}
            }else if(stage<=3){
              // 猿・原人（ふつうは家を建てないが、昔の世界から移した場合など）：枝を立てかけた小屋。
              L(lodges,'lodge',0,.45,0,.62,.9,.62);
            }else if(stage===4){
              // 初期人類：骨の柱に獣の皮をかぶせたテント。大きな家は二つ並ぶ。
              L(tents,'tent',0,.6,0,.55,1.2,.55);door(.3,.18,.45);
              if(big){L(tents,'tent',.95,.5,0,.45,1,.45);}
            }else if(stage===5&&!big){
              // 人類：地面を掘り下げた竪穴住居（低い土の縁と、地面まで届く茅葺き屋根）。
              L(pits,'pit',0,.06,0,.7,.16,.7);L(thatch,'thatch',0,.62,0,.82,1.05,.82);door(.5,.18,.32);
            }else if(stage===5){
              // 人類の大きな家：高床式（4本の柱の上の板の部屋と茅の切妻屋根）。
              for(const [dx,dz] of [[-1,-1],[1,-1],[1,1],[-1,1]])L(stilts,'stilt',dx*.5,.35,dz*.36,.06,.7,.06);
              L(boxes,'box',0,.98,0,1.15,.55,.85);L(gables,'gable',0,1.25,0,1.4,1.7,1.05);door(.425,.24,.4,.72);
            }else{
              // 文明人：石とれんがの家と、赤い瓦の切妻屋根。大きな家は二階建て。
              const h=big?1.5:.75, d=big?1.1:.75;
              L(bricks,'brick',0,h/2,0,big?1.5:.95,h,d);L(tiles,'tile',0,h,0,big?1.75:1.15,big?1.3:.9,big?1.3:.92);door(d/2,.2,.42);
            }
          }
          nests.count=c.n1;walls.count=roofs.count=c.n2;
          doors.count=c.door;pads!.count=c.pad;pads!.instanceMatrix.needsUpdate=true;lodges.count=c.lodge;tents.count=c.tent;thatch.count=c.thatch;pits.count=c.pit;boxes.count=c.box;gables.count=c.gable;stilts.count=c.stilt;bricks.count=c.brick;tiles.count=c.tile;
          for(const m of [nests,walls,roofs,doors,lodges,tents,thatch,pits,boxes,gables,stilts,bricks,tiles])m.instanceMatrix.needsUpdate=true;
        }
        if(posts&&rails){
          // 柵（段階12）：集落のまわりに、できた分だけ杭と横木を並べる。
          let p=0,q=0;const part=new T.Object3D();
          for(const t of (state.settlements??[]).filter(t=>t.abandoned===undefined&&(t.fence??0)>0)){
            const built=Math.round((t.fence??0)*FENCE_POSTS);
            for(let j=0;j<built;j++){
              const a=j/FENCE_POSTS*Math.PI*2, x=t.x+Math.cos(a)*FENCE_RADIUS, z=t.z+Math.sin(a)*FENCE_RADIUS, y=land.height(x,z);
              if(y<-.1)continue;
              part.position.set(x,y+.3,z);part.rotation.set(0,0,0);part.scale.set(.05,.6,.05);part.updateMatrix();posts.setMatrixAt(p++,part.matrix);
              if(j>0){
                const b=(j-.5)/FENCE_POSTS*Math.PI*2, mx=t.x+Math.cos(b)*FENCE_RADIUS, mz=t.z+Math.sin(b)*FENCE_RADIUS, my=land.height(mx,mz);
                for(const h of [.22,.44]){part.position.set(mx,my+h,mz);part.rotation.set(0,-b,0);part.scale.set(.04,.05,FENCE_RADIUS*Math.PI*2/FENCE_POSTS*1.02);part.updateMatrix();rails.setMatrixAt(q++,part.matrix);}
              }
            }
          }
          posts.count=p;rails.count=q;posts.instanceMatrix.needsUpdate=rails.instanceMatrix.needsUpdate=true;
        }
        const roadMesh=roads, logMesh=logs, rubbleMesh=rubble, sheafMesh=sheaves;
        if(soils&&ridges&&crops&&veggies&&stoneBase&&castleWalls&&castleRoofs&&roadMesh&&logMesh&&rubbleMesh&&sheafMesh){
          const live=(state.settlements??[]).filter(t=>t.abandoned===undefined);
          const part=new T.Object3D(), vegColor=new T.Color(), W=castleWalls, R=castleRoofs, roads=roadMesh, logs=logMesh, rubble=rubbleMesh, sheaves=sheafMesh;let a=0,b=0,cc=0,v=0,k1=0,k2=0,k3=0,rd=0,lg=0,rb=0,sh=0;
          const put=(mesh:T.InstancedMesh,i:number,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{part.position.set(x,y,z);part.scale.set(sx,sy,sz);part.updateMatrix();mesh.setMatrixAt(i,part.matrix);};
          for(const t of live){
            const f=t.field;
            if(f&&f.till>0){
              // 畑：耕した分だけ畝が並び、植えた作物が育ち、実ると赤や橙の野菜がのぞく。
              const y=land.height(f.x,f.z);part.rotation.set(0,0,0);
              put(soils,a++,f.x,y+.02,f.z,FIELD_HALF*2,.05,FIELD_HALF*2);
              const rows=Math.ceil(f.till*FIELD_ROWS);
              for(let r=0;r<rows;r++){
                const rz=f.z-FIELD_HALF+(r+.5)*FIELD_HALF*2/FIELD_ROWS;
                put(ridges,b++,f.x,y+.07,rz,FIELD_HALF*1.9,.07,.22);
                if(f.till>=1&&f.crop>0)for(let q=0;q<FIELD_COLS;q++){
                  const rx=f.x-FIELD_HALF+(q+.5)*FIELD_HALF*2/FIELD_COLS, size=.05+.15*f.crop;
                  put(crops,cc++,rx,y+.1+size*.8,rz,size,size*1.2,size);
                  if(f.crop>=.75){veggies.setColorAt(v,vegColor.setHSL((r*3+q)%4<2?.02:.08,.75,.5));put(veggies,v++,rx+.07,y+.14,rz+.06,.07,.07,.07);}
                }
              }
            }
            // 道：集落の中心から、それぞれの家の戸口の前まで、地面に沿って踏み固めた土の道。
            const town=t;
            for(const n of state.nests.filter(n=>n.species===town.species&&(n.level??1)>=2&&Math.hypot(n.x-town.x,n.z-town.z)<TOWN_RADIUS)){
              const dx=n.x-t.x, dz=n.z-t.z, len=Math.hypot(dx,dz)-1.4;
              if(len<.5)continue;
              const ang=Math.atan2(dx,dz), step=len/ROAD_PIECES;
              for(let i=0;i<ROAD_PIECES;i++){
                const f=(i+.5)*step, x=t.x+dx/Math.hypot(dx,dz)*f, z=t.z+dz/Math.hypot(dx,dz)*f, yy=land.height(x,z);
                if(yy<-.1)continue;
                part.position.set(x,yy+.025,z);part.rotation.set(0,ang,0);part.scale.set(.75,.04,step*1.05);part.updateMatrix();roads.setMatrixAt(rd++,part.matrix);
              }
            }
            // 資材置き場：集めた木は丸太、石は石の山、藁は束にして積む。
            const pile=(kind:'wood'|'stone'|'straw',mesh:T.InstancedMesh,count:number,a0:number)=>{
              const n=Math.min(PILE,Math.ceil(count));
              const cx=t.x+Math.cos(a0+t.id)*2.2, cz=t.z+Math.sin(a0+t.id)*2.2, yy=land.height(cx,cz);
              for(let i=0;i<n;i++){
                const row=Math.floor(i/3), col=i%3-1;
                part.rotation.set(0,a0+t.id,0);
                if(kind==='wood'){part.position.set(cx+col*.05,yy+.1+row*.17,cz+col*.18);part.scale.set(.42,.08,.08);}
                else if(kind==='stone'){part.position.set(cx+col*.17,yy+.08+row*.12,cz+(i%2)*.12);part.scale.set(.1,.08,.1);}
                else{part.position.set(cx+col*.17,yy+.13+row*.24,cz);part.scale.set(.09,.25,.09);}
                part.updateMatrix();mesh.setMatrixAt(kind==='wood'?lg++:kind==='stone'?rb++:sh++,part.matrix);
              }
            };
            pile('wood',logs,t.stock?.wood??0,0);pile('stone',rubble,t.stock?.stone??0,2.1);pile('straw',sheaves,t.stock?.straw??0,4.2);
            part.rotation.set(0,0,0);
            const k=t.castle;
            if(k&&k.progress>0){
              // 城：石垣 → 一層目の白壁と屋根 → 二層目 → 天守。できた分だけ積み上がる。
              const y=land.height(k.x,k.z), p=k.progress, turn=t.id*.9, half=CASTLE_RADIUS*.95, F=CASTLE_RADIUS/1.3;
              part.rotation.set(0,turn,0);
              const baseH=.75*F*.8*Math.min(1,p/.3);
              put(stoneBase,k1++,k.x,y+baseH/2,k.z,half*1.41,baseH,half*1.41);
              let top=y+baseH;
              const tiers:[number,number,number][]= [[.45,1.75,.55],[.68,1.25,.48],[.88,.85,.44]];
              tiers.forEach(([at,w,h],i)=>{
                if(p<at)return;
                put(W,k2++,k.x,top+h*F/2,k.z,w*F,h*F,w*F*.85);
                const roofAt=at+.1;
                if(p>=Math.min(roofAt,1)||i===2&&p>=1){put(R,k3++,k.x,top+(h+.22)*F,k.z,w*.95*F,.48*F,w*.82*F);}
                top+=(h+(i<2?.2:0))*F;
              });
            }
          }
          soils.count=a;ridges.count=b;crops.count=cc;veggies.count=v;stoneBase.count=k1;castleWalls.count=k2;castleRoofs.count=k3;
          roads.count=rd;logs.count=lg;rubble.count=rb;sheaves.count=sh;
          for(const m of [roads,logs,rubble,sheaves])m.instanceMatrix.needsUpdate=true;
          for(const m of [soils,ridges,crops,veggies,stoneBase,castleWalls,castleRoofs])m.instanceMatrix.needsUpdate=true;
          if(veggies.instanceColor)veggies.instanceColor.needsUpdate=true;
        }
        if(mounds&&holes){
          const list=(state.caves??[]).slice(0,MAX_CAVES), part=new T.Object3D();
          list.forEach((v,i)=>{
            const dug=.35+.65*Math.min(1,v.progress), y=land.height(v.x,v.z);
            part.position.set(v.x-Math.sin(v.yaw)*.25,y-.05,v.z-Math.cos(v.yaw)*.25);part.rotation.set(0,v.yaw,0);part.scale.set(.85*dug,.55*dug,.75*dug);part.updateMatrix();mounds!.setMatrixAt(i,part.matrix);
            part.position.set(v.x+Math.sin(v.yaw)*.42*dug,y+.01,v.z+Math.cos(v.yaw)*.42*dug);part.scale.set(.38*dug,.36*dug,1);part.updateMatrix();holes!.setMatrixAt(i,part.matrix);
          });
          mounds.count=holes.count=list.length;mounds.instanceMatrix.needsUpdate=holes.instanceMatrix.needsUpdate=true;
        }
      }
      weather?.update(env,now*.001,lit,renderer.getPixelRatio());
      // 洪水：水面が上がり、低い土地が水につかる。
      const rising=disaster?.kind==='flood'?Math.max(0,Math.min(1,(state!.elapsed-disaster.started)/60,(disaster.until-state!.elapsed)/60)):0;
      flood+=(rising-flood)*.05;
      if(lake)lake.position.y=flood*.5;
      // 獣道と亡きがら：2秒ごとに描き直す（変化はゆっくり）。
      if(trails&&remains&&state&&Math.floor(now/2000)!==lastTraceDraw){
        lastTraceDraw=Math.floor(now/2000);
        const tr=state.traces, m=new T.Object3D();let n=0;
        if(tr)for(let i=0;i<tr.size&&n<1600;i++)for(let j=0;j<tr.size&&n<1600;j++){
          const v=tr.trail[i*tr.size+j];if(v<.22)continue;
          const x=-tr.half+(i+.5)*2, z=-tr.half+(j+.5)*2, y=land.height(x,z);if(y<-.1)continue;
          m.position.set(x,y+.02,z);m.rotation.set(-Math.PI/2,0,i*.7+j);m.scale.setScalar(.7+Math.min(1,v)*.6);m.updateMatrix();trails.setMatrixAt(n++,m.matrix);
        }
        trails.count=n;trails.instanceMatrix.needsUpdate=true;
        let k=0;
        for(const c of state.carcasses??[]){
          if(k>=40)break;
          m.position.set(c.x,land.height(c.x,c.z)+.05,c.z);m.rotation.set(0,c.t,0);const sz=.12+Math.min(1,c.amount)*.3;m.scale.set(sz*1.4,sz*.45,sz);m.updateMatrix();remains.setMatrixAt(k++,m.matrix);
        }
        remains.count=k;remains.instanceMatrix.needsUpdate=true;
      }
      if(fishMesh){
        const swim=new T.Object3D();let n=0;const time=now*.001;
        for(const f of state!.fish??[]){
          const shown=Math.round(f.amount*4);
          for(let i=0;i<shown;i++){
            const a=time*(.5+i*.07)+i*1.6+f.x, r=.55+i*.18;
            swim.position.set(f.x+Math.cos(a)*r,flood*.5-.07-(i%2)*.05,f.z+Math.sin(a)*r);
            swim.rotation.set(0,-a,0);swim.scale.setScalar(.16+(i%3)*.03);swim.updateMatrix();fishMesh.setMatrixAt(n++,swim.matrix);
          }
        }
        fishMesh.count=n;fishMesh.instanceMatrix.needsUpdate=true;
      }
      if(blaze){
        const flame=new T.Object3D();let n=0;
        if(disaster&&disaster.kind!=='flood'&&heat>0){
          const spots=disaster.kind==='eruption'?8:16;
          for(let i=0;i<spots&&n<24;i++){
            const a=i/spots*Math.PI*2+(disaster.kind==='wildfire'?now*.0002:0);
            const rr=disaster.kind==='eruption'?(i===0?0:1.3):disaster.radius*.92;
            const x=disaster.x+Math.cos(a)*rr, z=disaster.z+Math.sin(a)*rr;
            if(!land.inside(x,z,.3))continue;
            const big=disaster.kind==='eruption'?(i===0?6:2.2):1.5, flicker=1+Math.sin(now*.017+i*1.7)*.18;
            flame.position.set(x,land.height(x,z)+.2*big*flicker,z);flame.scale.set(.16*big,.45*big*flicker*heat,.16*big);flame.updateMatrix();
            blaze.setMatrixAt(n++,flame.matrix);
          }
        }
        blaze.count=n;blaze.instanceMatrix.needsUpdate=true;
      }
      if(fires&&state){
        const towns=(state.settlements??[]).filter(t=>t.abandoned===undefined).slice(0,MAX_SETTLEMENTS);
        const flame=new T.Object3D();
        towns.forEach((t,i)=>{
          const flicker=1+Math.sin(now*.013+i*2)*.12+Math.sin(now*.031+i)*.08;
          flame.position.set(t.x,land.height(t.x,t.z)+.18*flicker,t.z);flame.scale.set(.13,.36*flicker,.13);flame.updateMatrix();fires!.setMatrixAt(i,flame.matrix);
        });
        fires.count=towns.length;fires.instanceMatrix.needsUpdate=true;
        if(roasts){
          let k=0;
          for(const t of towns)if(state.creatures.some(c=>c.action==='cook'&&c.meat&&Math.hypot(c.x-t.x,c.z-t.z)<2.2)){
            flame.rotation.set(0,now*.001,0);flame.position.set(t.x,land.height(t.x,t.z)+.55,t.z);flame.scale.set(.12,.09,.18);flame.updateMatrix();roasts.setMatrixAt(k++,flame.matrix);
          }
          flame.rotation.set(0,0,0);roasts.count=k;roasts.instanceMatrix.needsUpdate=true;
        }
        if(poles&&flags&&stones){
          let p=0, k=0;
          const color=new T.Color();
          for(const t of towns){
            color.setHSL(t.motif??0,.62,.52);
            const count=t.custom==='banners'?4:1;
            for(let j=0;j<count;j++){
              const a=j/count*Math.PI*2+.6+t.id, r=count>1?2.1:1.1, x=t.x+Math.cos(a)*r, z=t.z+Math.sin(a)*r, y=land.height(x,z);
              flame.rotation.set(0,0,0);flame.position.set(x,y+.6,z);flame.scale.set(.03,1.2,.03);flame.updateMatrix();poles.setMatrixAt(p,flame.matrix);
              // 旗は風に揺れる。
              flame.position.set(x+.2,y+1.02,z);flame.rotation.set(0,Math.sin(now*.002+j+t.id)*.4,0);flame.scale.set(.4,.26,1);flame.updateMatrix();
              flags.setMatrixAt(p,flame.matrix);flags.setColorAt(p,color);p++;
            }
            if(t.custom==='stones')for(let j=0;j<8;j++){
              const a=j/8*Math.PI*2, x=t.x+Math.cos(a)*.75, z=t.z+Math.sin(a)*.75;
              flame.rotation.set(j,j*2,0);flame.position.set(x,land.height(x,z)+.04,z);flame.scale.setScalar(.1);flame.updateMatrix();stones.setMatrixAt(k++,flame.matrix);
            }
          }
          flame.rotation.set(0,0,0);
          poles.count=flags.count=p;stones.count=k;
          poles.instanceMatrix.needsUpdate=flags.instanceMatrix.needsUpdate=stones.instanceMatrix.needsUpdate=true;
          if(flags.instanceColor)flags.instanceColor.needsUpdate=true;
        }
        fireMaterial.color.setRGB(1,.55+.1*Math.sin(now*.02),.25);
      }
    }
    for(const m of swaying)m.userData.time.value=now*.001;
    sync();
    let shadows=0;
    drawnAnimals=0;
    for(const a of [...animals.values()]){
      const c=a.creature;
      a.root.visible=!fields.field||rig.following===c.id||a.root.position.distanceToSquared(camera.position)<260**2;
      if(!a.root.visible&&!a.leaving){a.root.position.x=c.x;a.root.position.z=c.z;continue;}
      if(!a.leaving){
        // シミュレーションは約13回/秒で進むため、描画では位置を補間して段差のない動きにする。
        const tx=c.x, tz=c.z, p=a.root.position;
        if(Math.hypot(p.x-tx,p.z-tz)>2){p.x=tx;p.z=tz;}else{p.x+=(tx-p.x)*.3;p.z+=(tz-p.z)*.3;}
        // 飛んでいる個体は空中に、木に登った個体は木の上に描く。
        const tree=c.perch!==undefined?state?.trees?.find(t=>t.id===c.perch):undefined;
        // 木の上の個体は、葉の茂みの中に隠れないよう、てっぺんに座らせる。
        const crown=tree?tree.height*(.18+.82*tree.growth):0;
        const lift=c.flying?1.6:tree?crown*(treePine(tree.tint)?1.12:1.18):0;
        a.lift+=(lift-a.lift)*.08;
        p.y=Math.max(land.height(p.x,p.z),-.02)+a.lift;
        a.root.rotation.y+=Math.atan2(Math.sin(c.angle-a.root.rotation.y),Math.cos(c.angle-a.root.rotation.y))*.19;
        // 坂では体を斜面に沿わせる（上り坂は頭を上げ、下り坂は頭を下げる）。飛んでいる・木の上・水中では傾けない。
        if(a.root.rotation.order!=='YXZ')a.root.rotation.order='YXZ';
        const yaw=a.root.rotation.y, fx=Math.sin(yaw)*.45, fz=Math.cos(yaw)*.45;
        const grounded=!c.flying&&!tree&&land.height(p.x,p.z)>-.1;
        const pitch=grounded?-Math.atan2(land.height(p.x+fx,p.z+fz)-land.height(p.x-fx,p.z-fz),.9)*.75:0;
        a.root.rotation.x+=(Math.max(-.45,Math.min(.45,pitch))-a.root.rotation.x)*.12;
      }
      const kind=state?.species.find(s=>s.id===c.species);
      const holding=c.genes.arms&&c.genes.intelligence>.4&&kind?.tools!==undefined;
      const armed=holding&&kind?.weapons!==undefined;
      const leader=state?.settlements?.some(t=>t.leader===c.id&&t.abandoned===undefined)??false;
      const visible=a.update(now*.001,a.root.position.distanceToSquared(camera.position)>r*r*4.1,a.leaving,!a.leaving&&land.height(a.root.position.x,a.root.position.z)<-.14&&!c.flying,holding,!!c.flying,armed,leader);
      if(!visible&&a.leaving){island.remove(a.root);a.dispose();animals.delete(c.id);continue;}
      if(a.root.visible&&!a.leaving)drawnAnimals++;
      if(a.root.visible&&contactShadows&&shadows<contactShadows.instanceMatrix.count){
        const scale=humanStage(c.genes)?Math.min(a.root.scale.x,bodySize(c.genes)):a.root.scale.x;
        shadowMatrix.position.set(a.root.position.x,a.root.position.y-a.lift+.078,a.root.position.z);
        shadowMatrix.scale.set(scale*.80,scale*1.16,1);
        shadowMatrix.updateMatrix();contactShadows.setMatrixAt(shadows++,shadowMatrix.matrix);
      }
    }
    if(contactShadows){contactShadows.count=shadows;contactShadows.instanceMatrix.needsUpdate=true;}
    renderer.render(scene,camera);
    return true;
  }
  /** マスターモードの広いフィールドを表示する（undefined で通常の島だけに戻す）。 */
  function setField(field:Field|undefined){
    fields.set(field);
    fieldGround=field?{half:field.radius,height:(x:number,z:number)=>field.inIsland(x,z)?land.height(x,z):field.height(x,z),obstacles:land.obstacles}:undefined;
    if(rimMesh)rimMesh.visible=!field;
    if(!field&&camera.far!==250){camera.far=250;camera.updateProjectionMatrix();}
  }
  return {build,observe,draw,startMeteor,clearMeteor,setField,setCrowd:fields.setCrowd,setLiving:fields.setLiving,lookPoint:()=>({...lastLook}),drawnCount:()=>planetActive?(globe?.drawn()??0):drawnAnimals+fields.crowd(),setPreview(value:boolean){preview=value;},
    setPlanet(planet:Planet|undefined,groups?:NonNullable<Parameters<typeof fields.setCrowd>[0]>,density?:()=>{x:number;z:number;n:number}[]){
      if(planet&&groups&&density){
        if(!planetActive)rig.follow(undefined);
        globe??=planetView(renderer);
        globe.set(planet,{state:()=>state,groups,density,follow:id=>followListener?.(id)});
      }else globe?.set(undefined);
      planetActive=!!planet;
    },
    observeRegion(x:number,z:number){
      if(planetActive)return globe?.observeRegion(x,z)??false;
      const point=fields.focus(x,z);
      if(!point)return false;
      rig.focus(point,7);
      return true;
    },
    resetView(){if(planetActive)globe?.home();else rig.reset();},follow(id:number){if(planetActive)globe?.follow(id);else rig.follow(id);},onFollow(listener:(id:number|undefined)=>void){followListener=listener;},
    get following(){return planetActive?globe?.following:rig.following;},nameOf(id:number){return state?.species.find(s=>s.id===state?.creatures.find(c=>c.id===id)?.species)?.name;},
    /** 追尾中の生き物の家族：住む家と、その家の家族の人数。 */
    familyOf(id:number){const c=state?.creatures.find(c=>c.id===id);if(c?.home===undefined||!state)return undefined;return {home:c.home,size:state.creatures.filter(p=>p.home===c.home).length};}};
}

function makeMeteor(radius:number,surface:number){
  const group=new T.Group();
  const falling=new T.Group();
  const rockGeometry=new T.DodecahedronGeometry(1,0);
  const rockMaterial=new T.MeshStandardMaterial({color:0x672923,emissive:0xff3c12,emissiveIntensity:.55,flatShading:true});
  const fireGeometry=new T.ConeGeometry(1,1,16);
  const fireMaterial=new T.MeshBasicMaterial({color:0xff6427,transparent:true,opacity:.64,depthWrite:false});
  const coreMaterial=new T.MeshBasicMaterial({color:0xffbc54,transparent:true,opacity:.85,depthWrite:false});
  const blastGeometry=new T.RingGeometry(.76,1,48);
  const blastMaterial=new T.MeshBasicMaterial({color:0xffaa64,side:T.DoubleSide,transparent:true,depthWrite:false});
  const rock=new T.Mesh(rockGeometry,rockMaterial);
  const size=Math.max(.9,radius*.11);
  rock.scale.set(size,size*.86,size*.92);
  falling.add(rock);
  for(const [length,width,material] of [[5.4,1.28,fireMaterial],[3.7,.83,coreMaterial]] as const){
    const flame=new T.Mesh(fireGeometry,material);
    flame.scale.set(size*width,size*length,size*width);
    flame.position.y=size*(length*.40);
    falling.add(flame);
  }
  const wave=new T.Mesh(blastGeometry,blastMaterial);
  wave.rotation.x=-Math.PI/2;
  wave.position.y=surface+.15;
  group.add(falling,wave);
  return {
    group,
    render(fall:number,impact:number){
      falling.visible=fall<1;
      falling.position.y=surface+size*.84+radius*1.48*(1-fall**1.85);
      rock.rotation.set(fall*5.2,fall*3.1,fall*2.8);
      wave.visible=fall>=1;
      wave.scale.setScalar(size+radius*impact*1.2);
      blastMaterial.opacity=(1-impact)*.86;
    },
    dispose(){
      rockGeometry.dispose();fireGeometry.dispose();blastGeometry.dispose();
      rockMaterial.dispose();fireMaterial.dispose();coreMaterial.dispose();blastMaterial.dispose();
    }
  };
}

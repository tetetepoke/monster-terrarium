import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { growth, type Creature } from './ecosystem';
const sphere=new T.SphereGeometry(1,14,10);
const simple=new T.IcosahedronGeometry(1,0);
const cone=new T.ConeGeometry(1,1,7);
const dark=new T.MeshStandardMaterial({color:0x101a17,roughness:.33});
const glint=new T.MeshBasicMaterial({color:0xfff5d6});
const wood=new T.MeshStandardMaterial({color:0x7b5b3a,roughness:.9});
const stoneTip=new T.MeshStandardMaterial({color:0x9a968c,roughness:.8,flatShading:true});
const ivory=new T.MeshStandardMaterial({color:0xe7bd7d,roughness:.84});
const amber=new T.MeshStandardMaterial({color:0xf2a844,roughness:.68});
const stick=new T.CylinderGeometry(1,1,1,5);
function shape(p:T.Object3D, mat:T.Material, x:number,y:number,z:number, sx:number,sy:number,sz:number, geo:T.BufferGeometry=sphere){
  const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);p.add(m);return m;
}
export function animalMotif(g:Pick<Creature['genes'],'diet'|'fins'|'legs'>){
  if(g.fins)return 'fish';
  if(g.legs===2)return 'bird';
  if(g.legs===6)return 'beetle';
  if(g.diet==='meat')return 'lion';
  return 'deer';
}
/** 夜の輪郭の明るさ（0〜1）。描画側が毎フレーム設定する。 */
let nightGlow=0;
export const setNightGlow=(value:number)=>{nightGlow=value;};
export function creatureView(c:Pick<Creature,'genes'|'age'|'id'|'moving'|'action'|'sick'>){
  const g=c.genes, root=new T.Group(), body=new T.Group();
  root.add(body);root.scale.setScalar(g.size*growth(c));
  const motif=animalMotif(g);
  const fish=motif==='fish', bird=motif==='bird', lion=motif==='lion', deer=motif==='deer', beetle=motif==='beetle';
  const inheritedColor=new T.Color().setHSL(g.hue,.56,.35+g.fur*.20);
  const guide=fish?0x278e98:bird?0xd18837:lion?0xba7c3e:deer?0x9d754c:0x39664b;
  const coat=new T.MeshStandardMaterial({color:inheritedColor.lerp(new T.Color(guide),.62),roughness:.72});
  const trim=new T.MeshStandardMaterial({color:coat.color.clone().lerp(new T.Color(0xffdea5),.48),roughness:.78});
  const shell=new T.MeshStandardMaterial({color:coat.color.clone().multiplyScalar(.66),roughness:.56, flatShading:true});
  if(lion)shell.color.set(0x63331f).lerp(coat.color,.16);
  const legLength=(.5+g.legLength*.29)*(deer?1.27:beetle?.67:1);
  const torsoWidth=fish?.25+g.body*.08:bird?.35+g.body*.14:.43+g.body*.16;
  const torsoHeight=fish?.43:beetle?.33:.41;
  const torsoDepth=fish?.90:deer?.73:.65;
  const headScale=fish?.25:bird?.29:lion?.39:.32;
  const headRadius=headScale+g.head*.06;
  const headY=fish?.035:deer?.49:lion?.29:.23;
  const headZ=fish?.60:deer?.56:.49;
  function beak(group:T.Group,x:number,y:number,z:number){
    const bill=shape(group,amber,x,y,z,.13,.31,.115,cone);
    bill.rotation.x=Math.PI/2;
  }
  function antlers(group:T.Group,x:number,y:number,z:number){
    for(const side of [-1,1]){
      const beam=shape(group,ivory,x+side*.22,y+.24,z,.047,.52+g.horns*.18,.047,stick);
      beam.rotation.z=-side*.36;
      const branch=shape(group,ivory,x+side*.32,y+.37,z+.09,.034,.30,.034,stick);
      branch.rotation.x=.68;
      branch.rotation.z=-side*.54;
    }
  }
  function fishTail(group:T.Group,y:number,z:number){
    const height=.26+g.aquatic*.17;
    for(const side of [-1,1]){
      const lobe=shape(group,trim,0,y+side*.17,z,.048,height,.24,simple);
      lobe.rotation.x=side*-.45;
    }
  }
  // 2本脚の個体は胴体を起こして直立する。胴体・頭・模様は upper にまとめて傾ける。
  const biped=g.legs===2, upright=1.18;
  const upper=bird?new T.Group():body;
  if(bird){upper.rotation.x=-upright;upper.position.set(0,.3,-.04);body.add(upper);}
  const torso=shape(upper,coat,0,0,0,torsoWidth,torsoHeight,torsoDepth);
  shape(upper,trim,0,-.13,.22,torsoWidth*.84,torsoHeight*.7,torsoDepth*.72);
  if(beetle)shape(upper,shell,0,.19,-.14,torsoWidth*1.05,.31,.59);
  if(deer){
    const neck=shape(upper,coat,0,.26,.45,.25,.42,.22);
    neck.rotation.x=.32;
  }
  if(lion)shape(upper,shell,0,.15,.57,.55,.59,.38,simple);
  for(let i=0;i<4;i++)for(const side of [-1,1]){
    const spot=shape(upper,trim,side*torsoWidth*(.88-i*.03),torsoHeight*.53,-.43+i*.24,.06,.045,.10,simple);
    spot.visible=g.pattern>.22+i*.12;
  }
  // ヒレ：胴体の両脇と背中。
  const fins:T.Mesh[]=[];
  if(g.fins){
    for(const side of [-1,1]){
      const fin=shape(upper,trim,side*torsoWidth,-.07,.02,.045,.14+g.aquatic*.14,.25+g.aquatic*.20,simple);fin.rotation.z=side*.5;fins.push(fin);
    }
    shape(upper,trim,0,.43,-.18,.045,.25,.34,simple);
  }
  // 翼：背中に1対。飛ぶときは大きく羽ばたき、地上ではたたむ。
  const wings:T.Group[]=[];
  if((g.wings??0)>.5)for(const side of [-1,1]){
    const root=new T.Group();root.position.set(side*torsoWidth*.7,torsoHeight*.7,-.02);upper.add(root);
    const span=.45+g.wings*.55;
    shape(root,trim,side*span*.5,0,0,span*.5,.03,.3+g.wings*.12,simple);
    wings.push(root);
  }
  const head=new T.Group();
  head.position.set(0,headY,headZ);upper.add(head);
  shape(head,coat,0,.04,.08,headRadius,headRadius,.31);
  if(bird)beak(head,0,.032,.45);
  else if(!fish&&!beetle){
    shape(head,trim,0,-.09,.28,lion?.29:.20,.15,.20);
    shape(head,dark,0,-.033,.45,.085,.052,.038);
  }
  if(deer)antlers(head,0,.22,.02);
  const eyes:T.Mesh[]=[];
  for(let i=0;i<g.eyes;i++){
    const side=i%2?-1:1, upper=i>1;
    const x=side*headRadius*(upper?.56:fish?.96:.73), y=upper?.21:.12, z=fish?.17:.29, s=.041+g.eyeSize*.033;
    const eye=shape(head,dark,x,y,z,s,s*1.22,s*.70);
    eye.rotation.y=side*(fish?1.12:.50);eyes.push(eye);
    shape(eyeGroup(eye),glint,-.16,.28,.85,.25,.22,.12);
  }
  const ears:T.Group[]=[];
  if(lion||deer)for(const side of [-1,1]){
    const ear=new T.Group();head.add(ear);ear.position.set(side*.25,.24,.02);
    const length=lion?.12+g.ears*.045:.18+g.ears*.15;
    shape(ear,coat,0,length*.55,0,.12,length,.068);
    shape(ear,trim,0,length*.68,.052,.066,length*.58,.026);
    ears.push(ear);
  }
  if(beetle)for(const side of [-1,1]){
    const antenna=shape(head,dark,side*.22,.22,.20,.026,.43+g.horns*.14,.026,stick);
    antenna.rotation.x=.52;
    antenna.rotation.z=-side*.54;
  }
  const legs:{hip:T.Group;knee:T.Group}[]=[];
  for(let i=0;i<g.legs;i++){
    const side=i%2?-1:1;
    const hip=new T.Group();body.add(hip);
    hip.position.set(side*(biped?.2:.31),biped?-.05:-.13,biped?-.08:.43-Math.floor(i/2)*(.86/(g.legs/2-1)));
    const width=bird?.051:deer||beetle?.085:.16;
    const limb=bird?amber:coat;
    shape(hip,limb,0,-legLength*.21,0,width,legLength*.36,width*1.15);
    const knee=new T.Group();knee.position.y=-legLength*.52;hip.add(knee);
    shape(knee,limb,0,-legLength*.16,0,width*.68,legLength*.30,width*.76);
    shape(knee,bird?amber:deer?dark:trim,0,-legLength*.42,.08,width*.82,bird?.036:.075,bird?.20:.13);
    legs.push({hip,knee});
  }
  // 腕（2本脚の個体のみ）：肩から下がり、歩くと脚と逆に振れる。
  const arms:T.Group[]=[];
  let tool:T.Mesh|undefined, tip:T.Mesh|undefined;
  if(g.arms)for(const side of [-1,1]){
    const shoulder=new T.Group();shoulder.position.set(side*.36,.6,.16);body.add(shoulder);
    if(bird)shape(shoulder,shell,0,-.16,-.09,.14,.29,.40);
    else{
      shape(shoulder,coat,0,-.2,0,.1,.24,.11);
      shape(shoulder,trim,0,-.44,.02,.09,.08,.1);
    }
    // 道具（木の棒）。種族が道具を使うようになると右手に持つ。
    if(side===1){
      tool=shape(shoulder,wood,0,-.5,.18,.035,.035,.38,stick);tool.rotation.x=Math.PI/2.4;tool.visible=false;
      // 武器：棒の先に石の穂先（段階10）。
      tip=shape(tool,stoneTip,0,.55,0,2.2,.22,2.2,cone);tip.visible=false;
    }
    arms.push(shoulder);
  }
  const tail=new T.Group();body.add(tail);
  tail.position.set(0,bird?.53:.02,bird?-.39:-torsoDepth*.78);
  if(fish){
    shape(tail,coat,0,0,-.15,.095,.11,.23);
    fishTail(tail,0,-.36-g.tail*.17);
  }else if(bird){
    shape(tail,shell,0,-.07,-.32,.17,.085,.36+g.tail*.12,simple).rotation.x=-.35;
  }else if(lion){
    shape(tail,coat,0,.15,-g.tail*.48,.058,.057,.12+g.tail*.52).rotation.x=.24;
    shape(tail,shell,0,.24,-g.tail*.95-.12,.105,.105,.16);
  }else if(deer){
    shape(tail,trim,0,.07,-.12,.12,.13,.15);
  }

  // Preserve the silhouettes when the camera uses the low-detail model.
  const distant=new T.Group();root.add(distant);
  shape(distant,coat,0,bird?.47:0,0,torsoWidth,torsoHeight,torsoDepth,simple);
  shape(distant,coat,0,bird?.94:headY+(lion?.12:0),bird?.39:headZ+(lion?.23:0),headScale,headScale,.34,simple);
  if(fish){
    shape(distant,coat,0,0,-.88,.09,.10,.30,simple);
    fishTail(distant,0,-1.02-g.tail*.17);
    shape(distant,trim,0,.46,-.25,.055,.26,.33,simple);
  }else if(bird){
    beak(distant,0,.94,.78);
    shape(distant,shell,0,.55,-.50,.17,.11,.42,simple);
  }else if(lion){
    shape(distant,shell,0,.23,.54,.55,.56,.40,simple);
    shape(distant,trim,0,.29,.98,.24,.12,.17,simple);
    shape(distant,shell,0,.2,-1.0,.078,.09,.41,simple);
  }else if(deer)antlers(distant,0,headY+.15,headZ);
  else shape(distant,shell,0,.2,-.14,torsoWidth*1.04,.29,.62,simple);
  const distantLegs=new T.Group();
  for(let k=0;k<g.legs;k++){
    const side=k%2===0?-1:1;
    const z=biped?-.08:.38-Math.floor(k/2)*(.76/(g.legs/2-1));
    shape(distantLegs,bird?amber:coat,side*(biped?.18:.29),-legLength*(bird?.36:.5),z,bird?.047:.095,legLength*(bird?.82:.62),.10,simple);
  }
  // Batch the statically posed far model by material to keep draw calls bounded.
  const baked=[...bakeShape(distant),...bakeShape(distantLegs)];
  distant.add(distantLegs);
  // motion は歩き具合（0〜1）。移動フラグは混雑で一瞬ずつ切り替わるため、そのまま使うと脚と体が震えて見える。
  let sleeping=0, presence=0, motion=0, lowered=0, swim=0, fly=0, party=0;
  /** leaving が真のあいだは静かに小さくなって消える（死の描写を穏やかにするため）。戻り値は表示が残っているか。 */
  const healthy=coat.color.clone(), pale=new T.Color(0x9a9a8e);
  let shownSick=0, shownGlow=-1;
  function update(t:number,lod:boolean,leaving=false,swimming=false,holding=false,flying=false,armed=false){
    if(tool){tool.visible=holding;tool.scale.y=armed?.6:.38;if(tip)tip.visible=armed;}
    // 病気の個体は毛色が褪せる。
    const ill=c.sick??0;
    if(Math.abs(ill-shownSick)>.02){shownSick=ill;coat.color.copy(healthy).lerp(pale,ill*.7);}
    // 夜は毛色をほのかに発光させ、暗い地面から体の輪郭を浮かび上がらせる。
    if(Math.abs(nightGlow-shownGlow)>.01){shownGlow=nightGlow;coat.emissive.copy(coat.color).multiplyScalar(nightGlow*.32);trim.emissive.copy(trim.color).multiplyScalar(nightGlow*.26);}
    presence+=((leaving?0:1)-presence)*(leaving?.045:.08);
    root.scale.setScalar(g.size*growth(c)*Math.max(.001,presence));
    body.visible=!lod;distant.visible=lod;
    motion+=((c.moving?1:0)-motion)*(c.moving?.18:.06);
    const sleep=c.action==='sleep'&&!c.moving;
    sleeping+=(Number(sleep)-sleeping)*.12;
    const fighting=c.action==='contest';
    const pace=c.action==='hunt'||c.action==='flee'||fighting?11:7;
    const gait=t*pace+c.id;
    swim+=((swimming?1:0)-swim)*.1;
    // 泳いでいるときは水面に体を浮かべ、脚を小さくかく。
    body.position.y=(legLength+.17-sleeping*(legLength*.77)+Math.sin(t*2+c.id)*.023+
      Math.abs(Math.sin(gait))*.075*motion*(1-swim))*(1-swim)+swim*(Math.sin(t*2.4+c.id)*.03-.05);
    fins.forEach((fin,i)=>fin.rotation.x=Math.sin(t*(4+swim*5)+i*Math.PI)*.35);
    // 祭り：踊りでは跳ね、歌では体を揺らす。
    party+=((c.action==='celebrate'?1:0)-party)*.08;
    if(party>.01){body.position.y+=Math.abs(Math.sin(t*6+c.id))*.12*party;body.rotation.z=Math.sin(t*2.5+c.id)*.12*party;}else body.rotation.z=0;
    distant.position.y=body.position.y;
    distantLegs.scale.y=1-swim*.92;
    fly+=((flying?1:0)-fly)*.1;
    wings.forEach((w,i)=>{const side=i?1:-1;w.rotation.z=side*(-(1-fly)*1.15+fly*Math.sin(t*14+c.id)*.75);});
    torso.scale.y=torsoHeight+Math.sin(t*2+c.id)*.017;
    lowered+=(Number(!c.moving&&(c.action==='eat'||c.action==='drink'))-lowered)*.08;
    head.rotation.x=(bird?upright*.85:0)+(fighting?.22+.18*Math.sin(t*12):0)+lowered*.48+(.04+lowered*.09)*Math.sin(t*5+c.id);
    tail.rotation.y=Math.sin(t*(fish?7:c.action==='play'||c.action==='court'?9:3)+c.id)*(fish?.53:.31);
    ears.forEach((ear,i)=>ear.rotation.z=(i?1:-1)*(.26+Math.sin(t*3+c.id+i)*.09+sleeping*.41));
    eyes.forEach(eye=>eye.visible=!sleep&&(t+c.id*.71)%4.3> .11);
    legs.forEach(({hip,knee},i)=>{
      const wave=Math.sin(gait+(i%2+Math.floor(i/2))*Math.PI)*motion;
      hip.scale.setScalar(1-swim*.92);
      hip.rotation.x=wave*.58*(1-swim*.5)*(1-fly)+fly*-.7+(biped?.2:i<2?-.87:.82)*sleeping;
      knee.rotation.x=Math.max(0,-wave)*.48+sleeping*.85;
    });
    arms.forEach((arm,i)=>{arm.rotation.x=Math.sin(gait+(i?0:Math.PI))*.5*motion+lowered*-.9+sleeping*-.3-party*(2.2+Math.sin(t*6+i)*.4);});
    return presence>.02;
  }
  return {root,update,dispose(){baked.forEach(geometry=>geometry.dispose());coat.dispose();trim.dispose();shell.dispose();}};
}
function eyeGroup(eye:T.Mesh){
  const group=new T.Group();eye.add(group);return group;
}

function bakeShape(group:T.Group){
  const batches=new Map<T.Material,T.BufferGeometry[]>();
  for(const part of group.children){
    if(!(part instanceof T.Mesh))continue;
    part.updateMatrix();
    const geometry=part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone();
    geometry.applyMatrix4(part.matrix);
    const material=part.material as T.Material;
    const batch=batches.get(material);
    if(batch)batch.push(geometry);
    else batches.set(material,[geometry]);
  }
  group.clear();
  return Array.from(batches,([material,parts])=>{
    const geometry=mergeGeometries(parts);
    parts.forEach(part=>part.dispose());
    group.add(new T.Mesh(geometry,material));
    return geometry;
  });
}

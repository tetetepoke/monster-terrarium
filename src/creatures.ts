import * as T from 'three';
import { growth, type Creature } from './ecosystem';
const sphere=new T.SphereGeometry(1,14,10);
const simple=new T.IcosahedronGeometry(1,0);
const cone=new T.ConeGeometry(1,1,7);
const dark=new T.MeshStandardMaterial({color:0x101a17,roughness:.33});
const glint=new T.MeshBasicMaterial({color:0xfff5d6});
function shape(p:T.Group, mat:T.Material, x:number,y:number,z:number, sx:number,sy:number,sz:number, geo:T.BufferGeometry=sphere){
  const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.scale.set(sx,sy,sz);p.add(m);return m;
}
export function creatureView(c:Creature){
  const g=c.genes, root=new T.Group(), body=new T.Group();
  root.add(body);root.scale.setScalar(g.size*growth(c));
  const coat=new T.MeshStandardMaterial({color:new T.Color().setHSL(g.hue,.47,.36+g.fur*.19),roughness:.72});
  const trim=new T.MeshStandardMaterial({color:coat.color.clone().lerp(new T.Color(0xffdea5),.48),roughness:.78});
  const shell=new T.MeshStandardMaterial({color:coat.color.clone().multiplyScalar(.66),roughness:.56, flatShading:true});
  const legLength=.5+g.legLength*.29;
  const torso=shape(body,coat,0,0,0,.43+g.body*.16,.41,.65);
  shape(body,trim,0,-.13,.27,.405,.31,.46);
  if(g.shell>.67)shape(body,shell,0,.13,-.15,.52,.43,.58,simple);
  for(let i=0;i<4;i++)for(const side of [-1,1]){
    const spot=shape(body,trim,side*(.39-i*.018),.23,-.43+i*.24,.085,.05,.12,simple);
    spot.visible=g.pattern>.22+i*.12;
  }
  const head=new T.Group();
  head.position.set(0,.23,.49);body.add(head);
  shape(head,coat,0,.04,.08,.34+g.head*.08,.31+g.head*.08,.38);
  shape(head,trim,0,-.09,.30,.27,.185,.23);
  shape(head,dark,0,-.033,.5,.09,.059,.035);
  const eyes:T.Mesh[]=[];
  for(let i=0;i<g.eyes;i++){
    const side=i%2?-1:1, upper=i>1;
    const x=side*(upper?.17:.27), y=upper?.27:.12, z=upper?.29:.35, s=.061+g.eyeSize*.045;
    const eye=shape(head,dark,x,y,z,s,s*1.22,s*.70);eyes.push(eye);
    shape(eyeGroup(eye),glint,-.16,.28,.85,.25,.22,.12);
  }
  const ears:T.Group[]=[];
  for(const side of [-1,1]){
    const ear=new T.Group();head.add(ear);ear.position.set(side*.27,.26,.02);
    shape(ear,coat,0,.125,0,.13,.18+g.ears*.20,.095);
    shape(ear,trim,0,.15,.06,.074,.127+g.ears*.15,.041);ears.push(ear);
    if(g.horns>.60){
      const horn=shape(head,trim,side*.18,.43,-.08,.09,.25+g.horns*.21,.09,cone);
      horn.rotation.z=side*-.22;
    }
  }
  const legs:{hip:T.Group;knee:T.Group}[]=[];
  for(let i=0;i<g.legs;i++){
    const side=i%2?-1:1;
    const hip=new T.Group();body.add(hip);
    hip.position.set(side*.31,-.13,.43-Math.floor(i/2)*(.86/(g.legs/2-1)));
    shape(hip,coat,0,-legLength*.21,0,.15,legLength*.36,.18);
    const knee=new T.Group();knee.position.y=-legLength*.52;hip.add(knee);
    shape(knee,coat,0,-legLength*.16,0,.095,legLength*.26,.104);
    shape(knee,trim,0,-legLength*.42,.05,.12,.088,.16);
    legs.push({hip,knee});
  }
  const tail=new T.Group(); tail.position.set(0,.02,-.52);body.add(tail);
  const tailTip=new T.Group();
  shape(tail,coat,0,0,-g.tail*.29,.137,.14,g.tail*.42);
  tailTip.position.z=-g.tail*.51;tail.add(tailTip);
  shape(tailTip,trim,0,.04,-g.tail*.23,.09,.10,g.tail*.34);
  const distant=new T.Group();root.add(distant);
  shape(distant,coat,0,legLength+.2,0,.47,.45,.72,simple);
  shape(distant,trim,0,legLength+.37,.53,.33,.31,.34,simple);
  // motion は歩き具合（0〜1）。移動フラグは混雑で一瞬ずつ切り替わるため、そのまま使うと脚と体が震えて見える。
  let sleeping=0, presence=0, motion=0, lowered=0;
  /** leaving が真のあいだは静かに小さくなって消える（死の描写を穏やかにするため）。戻り値は表示が残っているか。 */
  function update(t:number,lod:boolean,leaving=false){
    presence+=((leaving?0:1)-presence)*(leaving?.045:.08);
    root.scale.setScalar(g.size*growth(c)*Math.max(.001,presence));
    body.visible=!lod;distant.visible=lod;
    motion+=((c.moving?1:0)-motion)*(c.moving?.18:.06);
    const sleep=c.action==='sleep'&&!c.moving;
    sleeping+=(Number(sleep)-sleeping)*.12;
    const pace=c.action==='hunt'||c.action==='flee'?11:7;
    const gait=t*pace+c.id;
    body.position.y=legLength+.17-sleeping*(legLength*.77)+Math.sin(t*2+c.id)*.023+
      Math.abs(Math.sin(gait))*.075*motion;
    torso.scale.y=.41+Math.sin(t*2+c.id)*.017;
    lowered+=(Number(!c.moving&&(c.action==='eat'||c.action==='drink'))-lowered)*.08;
    head.rotation.x=lowered*.48+(.04+lowered*.09)*Math.sin(t*5+c.id);
    tail.rotation.y=Math.sin(t*(c.action==='play'||c.action==='court'?9:3)+c.id)*.31;
    tailTip.rotation.y=Math.sin(t*3+c.id-.6)*.27;
    ears.forEach((ear,i)=>ear.rotation.z=(i?1:-1)*(.26+Math.sin(t*3+c.id+i)*.09+sleeping*.41));
    eyes.forEach(eye=>eye.visible=!sleep&&(t+c.id*.71)%4.3> .11);
    legs.forEach(({hip,knee},i)=>{
      const wave=Math.sin(gait+(i%2+Math.floor(i/2))*Math.PI)*motion;
      hip.rotation.x=wave*.58+(i<2?-.87:.82)*sleeping;
      knee.rotation.x=Math.max(0,-wave)*.48+sleeping*.85;
    });
    return presence>.02;
  }
  return {root,update,dispose(){coat.dispose();trim.dispose();shell.dispose();}};
}
function eyeGroup(eye:T.Mesh){
  const group=new T.Group();eye.add(group);return group;
}

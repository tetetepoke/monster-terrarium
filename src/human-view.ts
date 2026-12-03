import * as T from 'three';
import { archetype } from './bestiary';
import { bakeTree } from './bake-mesh';
import { humanAge, humanSex } from './human-appearance';
import { humanMotion, motionFrame } from './human-motion';
import { growth, type Creature, type Genome } from './ecosystem';

const stages=[
  {file:'archaic-human',height:1.48},
  {file:'early-human',height:1.59},
  {file:'village-human',height:1.68},
  {file:'civilized-human',height:1.71},
  // 侍（段階13）：文明人の体に、赤い鎧・髷・刀を足す。
  {file:'civilized-human',height:1.73,armor:true},
] as const;
type Stage=typeof stages[number];
type RenderCreature=Pick<Creature,'genes'|'age'|'id'|'moving'|'action'|'sick'|'provisions'|'perch'|'hidden'|'gesture'|'load'> & Partial<Pick<Creature,'stress'>>;
type View={
  root:T.Group;
  update(t:number,lod:boolean,leaving?:boolean,swimming?:boolean,holding?:boolean,flying?:boolean,armed?:boolean,leader?:boolean):boolean;
  dispose():void;
  ready?:Promise<void>;
};

export const humanStage=(g:Genome)=>stages[(archetype(g.form)?.primate??0)-3];
export const humanHeight=(stage:Stage,size:number)=>stage.height*T.MathUtils.clamp(1+(size-.78)*.35,.84,1.16);

type Model={object:T.Object3D; height:number};
const cache=new Map<string,Promise<Model|undefined>>();
function model(stage:Stage,low:boolean){
  const file=stage.file+(low?'-low':'');
  let pending=cache.get(file);
  if(!pending){
    pending=import('three/addons/loaders/GLTFLoader.js')
      .then(({GLTFLoader})=>new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/humans/${file}.glb`))
      .then(gltf=>{
        const object=gltf.scene;
        const bounds=new T.Box3().setFromObject(object);
        const height=bounds.max.y-bounds.min.y;
        if(low){
          const source=new Set<T.BufferGeometry>();
          object.traverse(node=>{if(node instanceof T.Mesh)source.add(node.geometry);});
          const head=object.getObjectByName('Head');
          if(head)object.attach(head);
          head?.removeFromParent();
          bakeTree(object);
          if(head){
            bakeTree(head);
            object.add(head);
          }
          source.forEach(geometry=>geometry.dispose());
        }
        object.position.y=-bounds.min.y;
        return {object,height};
      }).catch(()=>undefined);
    cache.set(file,pending);
  }
  return pending;
}

const itemGeometry=new T.IcosahedronGeometry(1,0);
const shaftGeometry=new T.CylinderGeometry(.013,.019,.48,6);
const propWood=new T.MeshStandardMaterial({color:0x65402b});
const propStone=new T.MeshStandardMaterial({color:0x9ca0a0});
const tearMaterial=new T.MeshStandardMaterial({color:0x87c8ed,roughness:.3});
const smileMaterial=new T.MeshStandardMaterial({color:0x472520,roughness:1});
const cloth=new T.MeshStandardMaterial({color:0xa32922});
const armorRed=new T.MeshStandardMaterial({color:0x8a2b25,roughness:.5}), lacquer=new T.MeshStandardMaterial({color:0x1d1a1c,roughness:.45}), gold=new T.MeshStandardMaterial({color:0xd8a640,roughness:.4,metalness:.3}), blade=new T.MeshStandardMaterial({color:0xd9dde2,roughness:.25,metalness:.6});
const berry=new T.MeshStandardMaterial({color:0xe3a253});

function instance(template:Model,g:Genome){
  const object=template.object.clone(true);
  const materials=new Map<T.Material,T.MeshStandardMaterial>();
  object.traverse(node=>{
    if(!(node instanceof T.Mesh)||!(node.material instanceof T.MeshStandardMaterial))return;
    const source=node.material;
    let material=materials.get(source);
    if(!material){
      material=source.clone();
      if(source.name==='Skin')material.color.multiplyScalar(.85+g.hue*.28);
      if(source.name==='Hair')material.color.multiplyScalar(.88+g.fur*.32);
      materials.set(source,material);
    }
    node.material=material;
  });
  const rig=new T.Group();
  rig.scale.setScalar(1/template.height);
  rig.add(object);
  const head=object.getObjectByName('Head');
  const headScale=head?.scale.clone();
  return {rig,object,head,headScale,materials:[...materials.values()].map(material=>({material,color:material.color.clone()}))};
}

function nearRig(object:T.Object3D,armor=false){
  const node=(name:string)=>object.getObjectByName(name)??new T.Object3D();
  const arms=['L','R'].map(side=>({shoulder:node('Shoulder'+side),elbow:node('Elbow'+side)}));
  const legs=['L','R'].map(side=>({hip:node('Hip'+side),knee:node('Knee'+side),foot:node('Foot'+side)}));
  const head=node('Head'), torso=node('Torso');
  const kit=new T.Group(), shaft=new T.Mesh(shaftGeometry,propWood), stone=new T.Mesh(itemGeometry,propStone);
  shaft.rotation.x=1.18;stone.position.set(0,.09,.24);stone.scale.set(.04,.045,.08);kit.add(shaft,stone);
  kit.position.set(0,-.23,.03);arms[1].elbow.add(kit);
  const band=new T.Mesh(itemGeometry,cloth);band.position.set(0,.148,.018);band.scale.set(.101,.022,.087);head.add(band);
  const basket=new T.Group(), pouch=new T.Mesh(itemGeometry,propWood), fruit=new T.Mesh(itemGeometry,berry);
  pouch.scale.set(.061,.055,.048);fruit.position.set(0,.045,.008);fruit.scale.set(.048,.028,.035);basket.add(pouch,fruit);
  basket.position.set(0,-.24,.045);arms[0].elbow.add(basket);
  const carriedOnBelt=object.getObjectByName('ForagingPouch');
  if(carriedOnBelt)carriedOnBelt.visible=false;
  const tears=new T.Group(), smile=new T.Group();
  for(const side of [-1,1]){
    const tear=new T.Mesh(itemGeometry,tearMaterial);
    tear.position.set(side*.037,.083,.098);tear.scale.set(.005,.016,.005);tears.add(tear);
    const edge=new T.Mesh(itemGeometry,smileMaterial);
    edge.position.set(side*.014,.064,.106);edge.rotation.z=side*.38;edge.scale.set(.011,.004,.005);smile.add(edge);
  }
  const mouth=new T.Mesh(itemGeometry,smileMaterial);
  mouth.position.set(0,.059,.105);mouth.scale.set(.023,.007,.006);smile.add(mouth);
  head.add(tears,smile);
  // 侍の鎧：赤い胴に黒い縞と金の帯、肩の大袖、腰の草摺、髷。刀は槍の代わり。
  let katana:T.Group|undefined;
  if(armor){
    const plate=(parent:T.Object3D,m:T.Material,x:number,y:number,z:number,sx:number,sy:number,sz:number)=>{const p=new T.Mesh(itemGeometry,m);p.position.set(x,y,z);p.scale.set(sx,sy,sz);parent.add(p);return p;};
    plate(torso,armorRed,0,.16,.005,.19,.2,.13);
    for(let i=0;i<3;i++)plate(torso,lacquer,0,.24-i*.07,.006,.195,.012,.135);
    plate(torso,gold,0,.03,.006,.2,.014,.138);
    plate(torso,lacquer,0,-.05,0,.21,.075,.145);
    for(const arm of arms)plate(arm.shoulder,armorRed,0,-.03,0,.07,.07,.07);
    const knot=plate(head,lacquer,0,.2,-.02,.022,.022,.06);knot.rotation.x=-.3;
    katana=new T.Group();
    const hilt=new T.Mesh(shaftGeometry,lacquer);hilt.scale.set(1,.45,1);
    const edge=new T.Mesh(itemGeometry,blade);edge.position.set(0,.43,0);edge.scale.set(.012,.33,.005);
    katana.add(hilt,edge);katana.rotation.x=1.18;katana.position.set(0,-.23,.03);katana.visible=false;arms[1].elbow.add(katana);
    kit.visible=false;
  }
  return {arms,legs,head,torso,kit,stone,band,basket,tears,smile,katana,armor};
}

export function humanView(c:RenderCreature,stage:Stage,makeFallback:()=>View,night:()=>number):View{
  const root=new T.Group(), body=new T.Group();
  const female=humanSex(c.id)==='female';
  root.add(body);
  let near:ReturnType<typeof instance>|undefined, far:ReturnType<typeof instance>|undefined;
  let pose:ReturnType<typeof nearRig>|undefined, nearLoad:Promise<void>|undefined;
  let fallback:View|undefined, gone=false, presence=0, glow=-1, sickness=-1, gray=-1;
  const getNear=()=>nearLoad??=model(stage,false).then(template=>{
    if(!template||gone)return;
    near=instance(template,c.genes);
    pose=nearRig(near.object,'armor' in stage&&stage.armor);
    const hair=near.materials.find(({material})=>material.name==='Hair')?.material;
    if(hair&&((c.id%5!==0)===female)){
      const tiedHair=new T.Mesh(itemGeometry,hair);
      tiedHair.position.set(.026,.117,-.118);tiedHair.scale.set(.067,.076,.052);
      pose.head.add(tiedHair);
    }
    near.rig.visible=false;body.add(near.rig);
    glow=-1;
  });
  void model(stage,true).then(template=>{
    if(!template||gone)return;
    far=instance(template,c.genes);
    far.rig.visible=false;body.add(far.rig);
    glow=-1;
  });
  return {
    root,
    get ready(){return getNear();},
    update(t,lod,leaving=false,swimming=false,holding=false,flying=false,armed=false,leader=false){
      if(!lod)void getNear();
      const selected=lod?far??near:near??far;
      if(!selected){
        fallback??=makeFallback();
        if(!fallback.root.parent)root.add(fallback.root);
        return fallback.update(t,lod,leaving,swimming,holding,flying,armed,leader);
      }
      if(fallback){fallback.root.removeFromParent();fallback.dispose();fallback=undefined;}
      presence+=(Number(!leaving)-presence)*(leaving?.075:.17);
      const {child,elder}=humanAge(c);
      const adultSize=humanHeight(stage,c.genes.size);
      const scale=adultSize*(female?.955:1)*growth(c)*(1-elder*.035)*Math.max(.001,presence);
      root.scale.set(scale*(female?.94:1)*(1-child*.12),scale,scale);
      if(selected.head&&selected.headScale)selected.head.scale.copy(selected.headScale).multiplyScalar(1+child*.35);
      if(near)near.rig.visible=selected===near;
      if(far)far.rig.visible=selected===far;
      const kind=humanMotion(c,child>0,leaving);
      const frame=motionFrame(kind,t,c.id,elder);
      const ease=(current:number,target:number)=>current+(target-current)*.22;
      body.position.y=ease(body.position.y,frame.drop+frame.bounce);
      body.rotation.z=ease(body.rotation.z,frame.lie+frame.roll);
      if(selected===far)selected.rig.rotation.x=ease(selected.rig.rotation.x,elder*.075+frame.lean*.32);
      if(pose&&selected===near){
        const {head,torso,arms,legs,kit,stone,band,basket,tears,smile}=pose;
        torso.rotation.x=ease(torso.rotation.x,(stage===stages[0]?.13:0)+elder*.18+frame.lean);
        torso.rotation.y=ease(torso.rotation.y,frame.twist);
        head.rotation.x=ease(head.rotation.x,-elder*.16+frame.nod);
        head.rotation.y=ease(head.rotation.y,frame.turn);
        // かごを持つ：食べ物を運ぶときと、木・石・藁の資材を運ぶとき（段階13）。
        const carrying=(c.provisions?.amount??0)>.02||c.load!==undefined;
        const chopping=kind==='chop';
        const katana=pose.katana;
        if(katana){katana.visible=(holding||armed)&&!carrying&&kind!=='sleep'&&!chopping;}
        kit.visible=(holding||chopping)&&!carrying&&kind!=='sleep'&&!(katana?.visible);
        kit.rotation.z=chopping?-Math.PI*.43:0;
        stone.visible=armed||chopping;
        band.visible=leader;basket.visible=carrying&&kind!=='sleep';
        tears.visible=kind==='cry';smile.visible=kind==='laugh'||kind==='dance';
        for(let i=0;i<2;i++){
          const side=i===0?-1:1;
          arms[i].shoulder.scale.y=1-child*.14;
          legs[i].hip.rotation.x=ease(legs[i].hip.rotation.x,frame.hip[i]);
          legs[i].hip.rotation.z=side*.035;
          legs[i].knee.rotation.x=ease(legs[i].knee.rotation.x,frame.knee[i]);
          legs[i].foot.rotation.x=ease(legs[i].foot.rotation.x,-frame.knee[i]*.30);
          arms[i].shoulder.rotation.x=ease(arms[i].shoulder.rotation.x,carrying&&i===0&&kind!=='sleep'?-.62:frame.arm[i]);
          arms[i].shoulder.rotation.z=ease(arms[i].shoulder.rotation.z,side*frame.reach[i]);
          arms[i].elbow.rotation.x=ease(arms[i].elbow.rotation.x,carrying&&i===0&&kind!=='sleep'?-.72:frame.elbow[i]);
        }
      }
      const ill=c.sick??0, light=night();
      if(Math.abs(ill-sickness)>.02||Math.abs(light-glow)>.02||Math.abs(elder-gray)>.02){
        for(const variant of [near,far])for(const {material,color} of variant?.materials??[]){
          material.color.copy(color);
          if(material.name==='Hair')material.color.lerp(silver,elder*.94);
          material.color.lerp(pale,ill*.45);
          material.emissive.copy(material.color).multiplyScalar(light*.18);
        }
        sickness=ill;glow=light;gray=elder;
      }
      return presence>.02;
    },
    dispose(){
      gone=true;
      fallback?.dispose();
      for(const variant of [near,far])for(const {material} of variant?.materials??[])material.dispose();
      root.clear();
    }
  };
}

const pale=new T.Color(0x9a9a8e), silver=new T.Color(0xc5c3b7);

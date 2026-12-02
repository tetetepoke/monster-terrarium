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

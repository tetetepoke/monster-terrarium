// 島の外の「近くで見える生き物」（マスターモード）。カメラの近くだけ、島と同じ生き物のモデルで描き、
// 歩く・草を食べる・休む・見回すといった暮らしを見せる。外の個体群（数と遺伝子）は地域の統計のまま変えず、
// ここで描く個体はその数に合わせた「見た目の代表」。保存はしない。
import * as T from 'three';
import { creatureView } from './creatures';
import type { Genome } from './ecosystem';
import { waterOnly } from './animal-shape';

/** 近くで1体ずつ描く最大数。 */
export const LIFE_MAX=36;
export type LifeSeed={key:string; genes:Genome; x:number; z:number; water:boolean};
type Mode='walk'|'graze'|'rest'|'look';
type Agent={
  seed:LifeSeed; view:ReturnType<typeof creatureView>;
  creature:{id:number;genes:Genome;age:number;moving:boolean;action:string;sick:boolean;provisions:number;perch?:number;hidden?:boolean;gesture?:number;load?:number;velocity:number;fatigue:number;stress:number};
  x:number; z:number; angle:number; tx:number; tz:number; mode:Mode; until:number; rng:number;
};
const hashKey=(key:string)=>{let h=2166136261;for(let i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;};

export function outerLife(parent:T.Object3D,height:(x:number,z:number)=>number,habitat:(x:number,z:number,water:boolean)=>boolean,waterLevel:number){
  const group=new T.Group();parent.add(group);
  const agents=new Map<string,Agent>();
  const random=(a:Agent)=>{a.rng=(Math.imul(a.rng,1664525)+1013904223)>>>0;return a.rng/4294967296;};
  /** 次にすることを決める：歩く（近くの行き先へ）・草を食べる・休む・見回す。 */
  function decide(a:Agent,time:number){
    const r=random(a);
    a.mode=r<.42?'walk':r<.72?'graze':r<.86?'look':'rest';
    a.until=time+(a.mode==='rest'?8+random(a)*14:a.mode==='walk'?4+random(a)*6:3+random(a)*6);
    if(a.mode==='walk'){
      for(let i=0;i<8;i++){
        const ang=random(a)*Math.PI*2, d=2+random(a)*6, x=a.seed.x+Math.cos(ang)*d, z=a.seed.z+Math.sin(ang)*d;
        if(habitat(x,z,a.seed.water)){a.tx=x;a.tz=z;return;}
      }
      a.mode='look';
    }
  }
  return {
    /** 近くに描く個体の一覧に合わせる。新しい個体は作り、いなくなった個体は消す。 */
    sync(seeds:LifeSeed[],time:number){
      const wanted=new Set(seeds.map(s=>s.key));
      for(const [key,a] of agents)if(!wanted.has(key)){group.remove(a.view.root);a.view.dispose();agents.delete(key);}
      for(const seed of seeds){
        if(agents.has(seed.key))continue;
        const id=1_000_000+hashKey(seed.key)%1_000_000_000;
        const creature={id,genes:seed.genes,age:600,moving:false,action:'explore',sick:false,provisions:0,velocity:0,fatigue:.2,stress:0};
        const view=creatureView(creature as unknown as Parameters<typeof creatureView>[0]);
        view.root.position.set(seed.x,seed.water?waterLevel:height(seed.x,seed.z),seed.z);
        group.add(view.root);
        const a:Agent={seed,view,creature,x:seed.x,z:seed.z,angle:(id%628)/100,tx:seed.x,tz:seed.z,mode:'look',until:0,rng:id};
        decide(a,time);agents.set(seed.key,a);
      }
    },
    /** 1フレーム進める（dt 秒）。 */
    animate(dt:number,time:number,far:(x:number,z:number)=>boolean){
      for(const a of agents.values()){
        if(time>=a.until)decide(a,time);
        const c=a.creature, speed=(waterOnly(c.genes)?.8:1)*Math.max(.4,(c.genes.speed??1))*1.1;
        let moving=false;
        if(a.mode==='walk'){
          const dx=a.tx-a.x, dz=a.tz-a.z, d=Math.hypot(dx,dz);
          if(d<.3){a.mode='look';a.until=time+2+random(a)*3;}
          else{
            const want=Math.atan2(dx,dz), turn=Math.atan2(Math.sin(want-a.angle),Math.cos(want-a.angle));
            a.angle+=Math.max(-2.5*dt,Math.min(2.5*dt,turn));
            const step=Math.min(d,speed*dt*(Math.abs(turn)>1?.4:1)), nx=a.x+Math.sin(a.angle)*step, nz=a.z+Math.cos(a.angle)*step;
            if(habitat(nx,nz,a.seed.water)){a.x=nx;a.z=nz;moving=true;}else{a.mode='look';a.until=time+1.5;}
          }
        }
        c.moving=moving;c.velocity+=((moving?speed:0)-c.velocity)*Math.min(1,dt*4);
        c.action=a.mode==='graze'?'forage':a.mode==='rest'?'rest':a.mode==='look'?'watch':'explore';
        c.fatigue=a.mode==='rest'?.9:.2;
        const p=a.view.root.position, y=a.seed.water?waterLevel:height(a.x,a.z);
        p.set(a.x,y,a.z);
        a.view.root.rotation.y+=Math.atan2(Math.sin(a.angle-a.view.root.rotation.y),Math.cos(a.angle-a.view.root.rotation.y))*.2;
        a.view.update(time,far(a.x,a.z),false,a.seed.water,false,false,false,false);
      }
    },
    count:()=>agents.size,
    clear(){for(const a of agents.values()){group.remove(a.view.root);a.view.dispose();}agents.clear();},
    dispose(){this.clear();parent.remove(group);}
  };
}

/** 本物の個体（生態系タイルで暮らす個体）を描く最大数。 */
export const LIVING_MAX=80;
/**
 * 生態系タイルの本物の個体を、島と同じモデルで描く（大規模世界 Phase 2）。
 * 位置・向き・行動はシミュレーションの個体そのものから取り、描画では位置を補間するだけ。
 */
export function livingView(parent:T.Object3D,height:(x:number,z:number)=>number,waterLevel:number){
  const group=new T.Group();parent.add(group);
  type Shown={view:ReturnType<typeof creatureView>;creature:Parameters<typeof creatureView>[0]&{angle:number;flying?:boolean};x:number;z:number;form:unknown};
  const shown=new Map<number,Shown>();
  return {
    /** 描く個体の一覧（ワールド座標つき）に合わせる。 */
    sync(list:{creature:Shown['creature']&{id:number};x:number;z:number}[]){
      const wanted=new Set<number>();
      for(const item of list.slice(0,LIVING_MAX)){
        const c=item.creature;wanted.add(c.id);
        const known=shown.get(c.id);
        if(known&&known.form===c.genes.form){known.creature=c;known.x=item.x;known.z=item.z;continue;}
        if(known){group.remove(known.view.root);known.view.dispose();}
        const view=creatureView(c);view.root.position.set(item.x,height(item.x,item.z),item.z);view.root.rotation.y=c.angle;
        group.add(view.root);shown.set(c.id,{view,creature:c,x:item.x,z:item.z,form:c.genes.form});
      }
      for(const [id,s] of shown)if(!wanted.has(id)){group.remove(s.view.root);s.view.dispose();shown.delete(id);}
    },
    animate(time:number,far:(x:number,z:number)=>boolean){
      for(const s of shown.values()){
        const p=s.view.root.position, c=s.creature;
        if(Math.hypot(p.x-s.x,p.z-s.z)>2){p.x=s.x;p.z=s.z;}else{p.x+=(s.x-p.x)*.3;p.z+=(s.z-p.z)*.3;}
        const h=height(p.x,p.z), swimming=h<=waterLevel&&!c.flying;
        p.y=Math.max(h,waterLevel-.02)+(c.flying?1.6:0);
        s.view.root.rotation.y+=Math.atan2(Math.sin(c.angle-s.view.root.rotation.y),Math.cos(c.angle-s.view.root.rotation.y))*.19;
        s.view.update(time,far(p.x,p.z),false,swimming,false,!!c.flying,false,false);
      }
    },
    count:()=>shown.size,
    clear(){for(const s of shown.values()){group.remove(s.view.root);s.view.dispose();}shown.clear();},
    dispose(){this.clear();parent.remove(group);}
  };
}

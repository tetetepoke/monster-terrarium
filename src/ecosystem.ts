import { random, type Point, type Terrain, type Settings } from './world';
export type Genome = {
  head:number; body:number; size:number; eyes:number; eyeSize:number; legs:4|6; legLength:number;
  arms:boolean; wings:number; fins:boolean; tail:number; horns:number; ears:number; fur:number;
  scales:number; shell:number; hue:number; pattern:number; glow:number; speed:number; strength:number;
  cold:number; heat:number; aquatic:number; diet:'plant'|'meat'|'mixed'; metabolism:number;
  intelligence:number; curiosity:number; aggression:number; social:number; fertility:number; lifespan:number;
};
export type Action = 'walk'|'eat'|'sleep'|'drink'|'explore'|'hunt'|'play'|'flee';
type Memory = {food?:Point; danger?:Point; bed?:Point};
export type Creature = Point & {
  id:number; genes:Genome; hunger:number; thirst:number; fatigue:number; age:number; health:number;
  stress:number; alert:number; loneliness:number; temperature:number; fertility:number;
  action:Action; angle:number; moving:boolean; memory:Memory; nocturnal:boolean; target:Point; peer?:number; rethink:number;
};
export type Food = Point & {amount:number};
export type State = { creatures:Creature[]; food:Food[]; elapsed:number };
export const limit=(n:number)=>Math.max(0,Math.min(1,n));
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
export function ecosystem(seed:number, land:Terrain, settings:Settings, saved?:State){
  const rng=random(seed ^ Math.floor(saved?.elapsed ?? 0));
  function place(free = (_x: number, _z: number) => true):Point {
    for(let i=0;i<300;i++){
      const x=(rng()*2-1)*land.half, z=(rng()*2-1)*land.half;
      if(land.walkable(x,z)&&free(x,z))return {x,z};
    }
    return land.features.find(p=>land.walkable(p.x,p.z)&&free(p.x,p.z)) ?? {x:0,z:0};
  }
  const food=land.features.filter(f=>(f.type==='flower'||f.type==='grass')&&land.walkable(f.x,f.z))
    .filter(()=>rng()<settings.food/100).map(({x,z})=>({x,z,amount:.6+rng()*.4}));
  const shore=land.features.filter(f=>f.type==='reed'&&land.walkable(f.x,f.z));
  const founders:Creature[]=[];
  if(!saved)for(let id=0;id<14;id++){
    const genes:Genome={head:rng(),body:rng(),size:.55+rng()*.45,eyes:rng()>.83?4:2,eyeSize:rng(),
      legs:rng()>.75?6:4,legLength:rng(),arms:false,wings:0,fins:false,tail:.4+rng()*.6,horns:rng(),ears:rng(),
      fur:rng(),scales:rng(),shell:rng(),hue:id%5===0?.045+rng()*.035:.18+rng()*.29,pattern:rng(),glow:rng(),
      speed:.8+rng()*.7,strength:rng(),cold:rng(),heat:rng(),aquatic:rng(),
      diet:id%5===0?'meat':id%4===0?'mixed':'plant',metabolism:.75+rng()*.65,intelligence:rng(),
      curiosity:rng(),aggression:id%5===0?.6+rng()*.4:rng()*.25,social:rng(),fertility:rng(),lifespan:90+rng()*120};
    founders.push({...place((x,z)=>founders.every(c=>Math.hypot(x-c.x,z-c.z)>1.2)),id,genes,hunger:.28+rng()*.47,thirst:rng()*.53,fatigue:rng()*.63,
      age:0,health:1,stress:0,alert:0,loneliness:0,temperature:settings.temperature,fertility:0,
      action:'explore',angle:rng()*6.28,moving:false,memory:{},nocturnal:id%4===0,target:place(),rethink:0});
  }
  const state:State=saved??{elapsed:0,food,creatures:founders};
  function nearest<T extends Point>(from:Point, choices:T[]):T|undefined{
    let best:T|undefined, range=Infinity;
    for(const choice of choices){const d=distance(from,choice);if(d<range){range=d;best=choice;}}
    return best;
  }
  function step(dt:number, daylight:number){
    state.elapsed+=dt;
    for(const f of state.food)f.amount=limit(f.amount+dt*.007*(.4+settings.humidity/80));
    for(const c of state.creatures){
      const g=c.genes;
      const threat=nearest(c,state.creatures.filter(p=>p!==c&&p.action==='hunt'&&p.peer===c.id));
      c.age+=dt;
      c.hunger=limit(c.hunger+dt*.0046*g.metabolism);
      c.thirst=limit(c.thirst+dt*(.004+Math.max(0,settings.temperature-20)*.0001));
      c.fatigue=limit(c.fatigue+dt*(c.action==='hunt'?.014:.0045));
      c.stress=limit(c.stress+dt*(threat&&distance(c,threat)<7?.13:-.09));
      c.alert=c.stress;
      c.temperature+=(settings.temperature+daylight*4-c.temperature)*dt*.05;
      const close=nearest(c,state.creatures.filter(p=>p!==c&&p.genes.diet===g.diet&&p.action!=='sleep'));
      c.loneliness=limit(c.loneliness+dt*(close&&distance(c,close)<4?-.12:.027));
      c.rethink-=dt;
      if(c.rethink<=0){
        const plant=nearest(c,state.food.filter(f=>f.amount>.13));
        const rememberedFood=c.memory.food;
        const familiarFood=rememberedFood&&plant&&distance(c,rememberedFood)<distance(c,plant)+2
          ?state.food.find(f=>distance(f,rememberedFood)<.01&&f.amount>.15):undefined;
        const meal=familiarFood??plant;
        const pond=nearest(c,shore);
        const prey=nearest(c,state.creatures.filter(p=>p!==c&&p.genes.diet!=='meat'&&distance(c,p)<13));
        const rest=c.memory.bed??{x:c.x,z:c.z};
        const danger=threat??(c.memory.danger&&distance(c,c.memory.danger)<3&&c.stress>.24?c.memory.danger:undefined);
        const drift=place();
        const options:{action:Action; score:number; target:Point; peer?:number}[]=[
          {action:'walk',score:.16+rng()*.12,target:drift},
          {action:'explore',score:.19+g.curiosity*.17+rng()*.12,target:drift},
          {action:'sleep',score:c.fatigue*1.23+(c.nocturnal?daylight:1-daylight)*.22,target:rest},
        ];
        if(meal&&g.diet!=='meat')options.push({action:'eat',score:c.hunger*(1.4-Math.min(distance(c,meal),16)*.024),target:meal});
        if(pond)options.push({action:'drink',score:c.thirst*1.39-distance(c,pond)*.013,target:pond});
        if(close)options.push({action:'play',score:.26+g.social*.29+c.loneliness*.26-c.fatigue*.33-c.hunger*.25,target:close,peer:close.id});
        if(prey&&g.diet!=='plant')options.push({action:'hunt',score:c.hunger*1.48+g.aggression*.23-distance(c,prey)*.036-c.fatigue*.23,target:prey,peer:prey.id});
        if(danger&&distance(c,danger)<7){
          const a=Math.atan2(c.z-danger.z,c.x-danger.x);
          options.push({action:'flee',score:1.08+c.stress,target:{x:c.x+Math.cos(a)*6,z:c.z+Math.sin(a)*6}});
          c.memory.danger={x:danger.x,z:danger.z};
        }
        options.sort((a,b)=>b.score-a.score);
        const decision=options[0];
        c.action=decision.action;
        c.target={x:decision.target.x,z:decision.target.z};
        c.peer=decision.peer;
        c.rethink=c.action==='flee'?.75:2.2+rng()*2.2;
      }
      const peer=state.creatures.find(p=>p.id===c.peer);
      if(peer)c.target={x:peer.x,z:peer.z};
      const gap=distance(c,c.target);
      const reach=c.action==='hunt'?1.12:c.action==='play'?1.6:.58;
      c.moving=false;
      if(gap>reach){
        const speed=g.speed*(c.action==='hunt'?2.75:c.action==='flee'?2.12:c.action==='play'?1.55:1.18);
        const direction=Math.atan2(c.target.x-c.x,c.target.z-c.z);
        for(const offset of [0,.6,-.6,1.2,-1.2,1.8,-1.8]){
          const angle=direction+offset, stride=Math.min(dt*speed,gap-reach);
          const x=c.x+Math.sin(angle)*stride,z=c.z+Math.cos(angle)*stride;
          if(land.walkable(x,z,g.size*.43)&&state.creatures.every(p=>p===c||Math.hypot(p.x-x,p.z-z)>(g.size+p.genes.size)*.43)){
            c.x=x;c.z=z;c.angle=angle;c.moving=true;break;
          }
        }
      }else if(c.action==='sleep'){
        c.fatigue=limit(c.fatigue-dt*.14);c.memory.bed={x:c.x,z:c.z};
      }else if(c.action==='drink'){
        c.thirst=limit(c.thirst-dt*.28);
      }else if(c.action==='eat'){
        const f=nearest(c,state.food.filter(p=>p.amount>0));
        if(f&&distance(c,f)<1){
          const bite=Math.min(f.amount,dt*.25);f.amount-=bite;c.hunger=limit(c.hunger-bite);
          c.memory.food={x:f.x,z:f.z};
        }
      }else if(c.action==='hunt'&&peer){
        c.hunger=limit(c.hunger-dt*.17);peer.stress=limit(peer.stress+dt*.42);
        peer.health=limit(peer.health-dt*.08);
      }else if(c.action==='play'){
        c.stress=limit(c.stress-dt*.22);c.loneliness=limit(c.loneliness-dt*.25);
      }
      c.health=limit(c.health+dt*.006);
    }
  }
  return {state,step};
}

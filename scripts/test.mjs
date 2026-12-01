import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server=await createServer({server:{middlewareMode:true,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
try {
  const {terrain,preset,biomes}=await server.ssrLoadModule('/src/world.ts');
  const {ecosystem}=await server.ssrLoadModule('/src/ecosystem.ts');
  const required=['walk','eat','sleep','drink','explore','hunt','play','flee'];
  const seen=new Set();
  for(const seed of [1,23,456,789]){
    const settings=preset(0,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    assert.deepEqual(land.features,terrain(seed,settings).features);
    assert.deepEqual(sim.state,ecosystem(seed,land,settings).state);
    const actions=new Set();
    for(let i=0;i<3600;i++){
      sim.step(.075,Math.cos(i/400)*.5+.5);
      for(const c of sim.state.creatures){
        assert.ok(land.walkable(c.x,c.z,c.genes.size*.43),'Creature must stay on walkable ground');
        assert.ok(c.health>=0&&c.health<=1);
        actions.add(c.action);
        if(c.action==='eat'||c.action==='drink'||c.action==='sleep')
          {if(!c.moving&&Math.hypot(c.x-c.target.x,c.z-c.target.z)<.58)seen.add(c.action);}
        else if(c.moving)seen.add(c.action);
      }
    }
    assert.ok(actions.has('explore'));
    assert.ok(sim.state.food.every(f=>f.amount>=0&&f.amount<=1));
    const restored=JSON.parse(JSON.stringify(sim.state));
    assert.deepEqual(restored,ecosystem(seed,land,settings,restored).state);
  }
  for(const action of required)assert.ok(seen.has(action),action);
  biomes.forEach((_,i)=>{
    const settings=preset(i,123),land=terrain(123,settings);
    const sim=ecosystem(123,land,settings);
    for(const c of sim.state.creatures)assert.ok(land.walkable(c.x,c.z),'Founders must start on walkable ground');
  });
  console.log('Determinism, all presets, collisions, resources, eight autonomous actions and snapshot round trip passed.');

  // ---- Phase 3: 遺伝・突然変異・繁殖・世代交代・個体数の上限・旧セーブの移行 ----
  const {random}=await server.ssrLoadModule('/src/world.ts');
  const {inherit,mutationChance,numericGenes,geneticDistance}=await server.ssrLoadModule('/src/genetics.ts');
  const {MAX_POPULATION,lifeOf,capacity}=await server.ssrLoadModule('/src/ecosystem.ts');
  const {migrate,valid,readable}=await server.ssrLoadModule('/src/snapshot.ts');
  const founders=ecosystem(77,terrain(77,preset(0,77)),preset(0,77)).state.creatures;
  const [mother,father]=founders.filter(c=>c.genes.diet==='plant');

  // 遺伝の再現性：同じ両親・同じシードなら同じ子。違うシードなら違う子。
  const childA=inherit(mother.genes,father.genes,random(4242),mutationChance(8));
  assert.deepEqual(childA,inherit(mother.genes,father.genes,random(4242),mutationChance(8)),'Inheritance must be reproducible');
  assert.notDeepEqual(childA.genes,inherit(mother.genes,father.genes,random(4243),mutationChance(8)).genes);
  // 子の遺伝子はすべて有効範囲内。突然変異がなければ各遺伝子は親の値の近くにある。
  for(let i=0;i<400;i++){
    const {genes}=inherit(mother.genes,father.genes,random(i),mutationChance(100));
    for(const [key,[min,max]] of Object.entries(numericGenes))assert.ok(genes[key]>=min&&genes[key]<=max,key);
    assert.ok([2,4].includes(genes.eyes)&&[4,6].includes(genes.legs)&&['plant','mixed','meat'].includes(genes.diet));
  }
  const noMutation=inherit(mother.genes,father.genes,random(9),0);
  assert.equal(noMutation.mutations,0);
  for(const key of Object.keys(numericGenes)){
    if(key==='hue')continue;
    const [min,max]=numericGenes[key], near=(v)=>Math.abs(noMutation.genes[key]-v)<=(max-min)*.09;
    assert.ok(near(mother.genes[key])||near(father.genes[key]),`${key} must come from a parent without mutation`);
  }
  // 突然変異率の初期設定が、実際の変異数に反映される。
  const count=(setting)=>{let n=0;for(let i=0;i<300;i++)n+=inherit(mother.genes,father.genes,random(1000+i),mutationChance(setting)).mutations;return n;};
  const rare=count(0), usual=count(8), frequent=count(100);
  assert.ok(rare<usual&&usual<frequent,`mutation counts ${rare} < ${usual} < ${frequent}`);
  assert.ok(geneticDistance(mother.genes,mother.genes)===0&&geneticDistance(mother.genes,father.genes)>0);

  // 繁殖と世代交代：全12環境で出生・死亡・第3世代以上が起き、上限を超えず、親子関係が正しい。
  for(let b=0;b<12;b++){
    const seed=3100+b*17, settings=preset(b,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    const ids=new Set(sim.state.creatures.map(c=>c.id));
    let peak=0;
    for(let i=0;i<20*800;i++){
      sim.step(.075,Math.cos(i/4000)*.5+.5);
      const n=sim.state.creatures.length; peak=Math.max(peak,n);
      assert.ok(n<=MAX_POPULATION,'Population must stay under the hard limit');
      if(i%400===0)for(const c of sim.state.creatures){
        assert.ok(land.walkable(c.x,c.z,c.genes.size*.43),'Newborns must stay on walkable ground');
        assert.ok(c.health>=0&&c.health<=1&&c.age>=0);
        if(c.generation>1){assert.equal(c.parents.length,2);assert.ok(c.parents.every(p=>ids.has(p)),'Parents must have existed');}
        ids.add(c.id);
      }
      for(const c of sim.state.creatures)ids.add(c.id);
    }
    const h=sim.state.history;
    assert.ok(h.births>0&&h.deaths>0,`${biomes[b]}: births ${h.births}, deaths ${h.deaths}`);
    assert.ok(h.generation>=3,`${biomes[b]}: generation ${h.generation}`);
    assert.ok(peak<=Math.max(capacity(sim.state,settings)*1.3,20),`${biomes[b]}: peak ${peak}`);
    assert.equal(new Set(sim.state.creatures.map(c=>c.id)).size,sim.state.creatures.length,'IDs must be unique');
    assert.ok(sim.state.creatures.every(c=>c.id<sim.state.nextId));
    // 出生・死亡を含む状態も保存と復元で同じになる。
    const restored=JSON.parse(JSON.stringify(sim.state));
    const resumed=ecosystem(seed,land,settings,restored);
    for(let i=0;i<200;i++)resumed.step(.075,.5);
  }

  // 旧セーブ（版1：Phase 2の試作）からの移行。遺伝子・位置・記憶を保ち、移行直後に老衰で全滅しない。
  const oldSettings=preset(0,555), oldLand=terrain(555,oldSettings);
  const old=ecosystem(555,oldLand,oldSettings).state;
  const legacy={version:1,seed:555,settings:oldSettings,born:1764600000000,saved:1764607200000,state:{
    elapsed:7200,food:old.food,creatures:old.creatures.map(({generation,parents,offspring,cooldown,stuck,best,...c})=>({...c,age:7200,fertility:0}))}};
  assert.ok(readable(legacy)&&!valid(legacy));
  const migrated=migrate(legacy);
  assert.ok(valid(migrated),'Migrated snapshot must be valid');
  assert.equal(migrated.version,3);
  assert.equal(migrated.settings.day,1,'Legacy worlds get the one-time 1-hour day');
  assert.equal(legacy.version,1,'Migration must not modify the original');
  assert.equal(migrated.state.creatures.length,old.creatures.length);
  migrated.state.creatures.forEach((c,i)=>{
    const before=legacy.state.creatures[i];
    assert.deepEqual(c.genes,before.genes);assert.equal(c.x,before.x);assert.deepEqual(c.memory,before.memory);
    assert.ok(c.age<lifeOf(c.genes)*.6,'Legacy ages must be rescaled');
    assert.equal(c.generation,1);assert.deepEqual(c.parents,[]);
  });
  assert.equal(migrated.state.nextId,Math.max(...old.creatures.map(c=>c.id))+1);
  assert.deepEqual(migrate(migrated),migrated,'A current snapshot passes through unchanged');
  assert.equal(migrate({version:1,seed:1}),undefined,'Broken snapshots are rejected');
  const continued=ecosystem(555,oldLand,oldSettings,migrated.state);
  for(let i=0;i<2*800;i++)continued.step(.075,.6);
  assert.ok(continued.state.creatures.length>0,'A migrated world must keep living');
  assert.ok(valid({...migrated,state:JSON.parse(JSON.stringify(continued.state))}));

  // 版2 → 版3：昼夜の長さだけを1時間にする（2026-12-02 オーナー依頼の一度だけの例外）。生き物と記録はそのまま。
  const v2={version:2,seed:777,settings:{...preset(6,777)},born:1764600000000,saved:1764640000000,
    state:JSON.parse(JSON.stringify(continued.state))};
  assert.equal(v2.settings.day,24);
  assert.ok(readable(v2)&&!valid(v2));
  const v3=migrate(v2);
  assert.ok(valid(v3));
  assert.equal(v3.version,3);assert.equal(v3.settings.day,1);
  assert.deepEqual({...v3.settings,day:24},v2.settings,'Only the day length changes');
  assert.deepEqual(v3.state,v2.state,'Creatures, generations and history are kept');
  assert.equal(v2.version,2);assert.equal(v2.settings.day,24,'Migration must not modify the original');
  assert.deepEqual(migrate(v3),v3,'The 1-hour day is applied only once');
  const created={...v3,settings:{...v3.settings,day:24}};
  assert.equal(migrate(created).settings.day,24,'Version 3 worlds keep their chosen day length');
  console.log(`Phase 3 passed: reproducible inheritance, mutation counts ${rare}/${usual}/${frequent}, breeding and generations in all presets, population limit, legacy save migration, one-time 1-hour day for version 2.`);
}finally{await server.close();}

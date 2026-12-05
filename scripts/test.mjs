import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server=await createServer({server:{middlewareMode:true,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
try {
  const {terrain,preset:currentPreset,biomes}=await server.ssrLoadModule('/src/world.ts');
  // 段階13で世界の広さの初期値を34mから72mに広げた。それより前の段階のテストは、調整した34mの世界で確かめる。
  const preset=(biome,seed)=>({...currentPreset(biome,seed),size:34});
  const {islandFogDensity,overviewWeight}=await server.ssrLoadModule('/src/weather-visibility.ts');
  const worstWeather={fog:1,rain:1,snow:1};
  assert.ok(islandFogDensity(9,8,worstWeather)>islandFogDensity(90,25,worstWeather));
  for(const radius of [12,28,36])for(const distance of [radius,3*radius,6*radius]){
    const density=islandFogDensity(distance,radius,worstWeather);
    assert.ok(Math.exp(-((density*(distance+radius*1.25))**2))>=1/3-1e-12);
  }
  assert.equal(islandFogDensity(8,12),.010);
  assert.equal(overviewWeight(7,17),0);
  assert.equal(overviewWeight(80,17),1);
  const {ecosystem}=await server.ssrLoadModule('/src/ecosystem.ts');
  const {bodySize,bodyRadius,foodDemand}=await server.ssrLoadModule('/src/animal-shape.ts');
  const lion={diet:'meat',legs:4,fins:false,size:1};
  const deer={...lion,diet:'plant'};
  const beetle={...deer,legs:6};
  assert.equal(bodySize(lion),1);
  assert.equal(bodySize(deer),.85);
  assert.equal(bodySize(beetle),.46);
  assert.equal(bodySize({...beetle,fins:true}),1);
  assert.ok(bodyRadius(beetle)<bodyRadius(deer)&&foodDemand(beetle)<foodDemand(deer)&&foodDemand(deer)<foodDemand(lion));
  {
    const {applyForm,archetypeByName}=await server.ssrLoadModule('/src/bestiary.ts');
    const {valid}=await server.ssrLoadModule('/src/snapshot.ts');
    const {MAX_NEST_FOOD}=await server.ssrLoadModule('/src/provisioning.ts');
    const settings=preset(0,2201);
    const flat=()=>{
      const land=terrain(2201,settings);
      return {...land,features:[],walkable:(x,z)=>Math.hypot(x,z)<land.base-.5,swimmable:()=>false,height:()=>1};
    };
    let sim=ecosystem(2201,flat(),settings);
    const [parent,child]=sim.state.creatures;
    for(const c of [parent,child]){
      applyForm(c.genes,archetypeByName('初期人類'),1);
      Object.assign(c,{species:parent.species,thirst:0,fatigue:0,health:1,nocturnal:false,memory:{},cooldown:100});
    }
    Object.assign(parent,{x:0,z:0,hunger:.25,age:195,rethink:0});
    Object.assign(child,{x:0,z:1.5,hunger:.6,age:0,parents:[parent.id],rethink:100,action:'sleep',target:{x:0,z:1.5}});
    const nest={id:0,x:0,z:0,species:parent.species,strength:1,built:0,level:2};
    sim.state.creatures=[parent,child];
    sim.state.nests=[nest];
    sim.state.nextNest=1;
    sim.state.food=[{x:4,z:0,amount:.85,age:0}];
    let gathered=false;
    for(let i=0;i<240&&!parent.provisions;i++){
      sim.step(.05,1);
      gathered ||= parent.action==='gather';
    }
    assert.ok(gathered&&parent.provisions,'The parent must autonomously gather and carry food');
    assert.ok(parent.x>2.5&&sim.state.food[0].amount<.5,'The carried food was removed from a distant food source');
    assert.ok(child.hunger>.6,'The child receives nothing before delivery');
    const snapshot=JSON.parse(JSON.stringify({version:4,state:sim.state,seed:2201,settings,born:0,saved:1}));
    assert.ok(valid(snapshot));
    assert.ok(!valid({...snapshot,state:{...snapshot.state,nests:[{...nest,provisions:-1}]}}));
    sim=ecosystem(2201,flat(),settings,snapshot.state);
    const [carrier,young]=sim.state.creatures;
    const home=sim.state.nests[0];
    let returning=false;
    for(let i=0;i<240&&carrier.provisions;i++){
      sim.step(.05,1);
      returning ||= carrier.action==='provision';
    }
    assert.ok(returning&&!carrier.provisions&&young.hunger<.42,'Reloaded parent returns and feeds the child');
    assert.ok(home.provisions>0&&home.provisions<=MAX_NEST_FOOD,'The surplus goes into the bounded nest pantry');
    const initial=home.provisions;
    sim.state.creatures=[];
    sim.step(15,1);
    assert.ok(home.provisions<initial,'Nest food spoils without being eaten');
    console.log('Household provisioning passed: gathering, travel, reload, feeding, storage and spoilage.');
  }
  {
    const {foodExperience,knownRisk,rememberSite}=await server.ssrLoadModule('/src/experience.ts');
    const {valid}=await server.ssrLoadModule('/src/snapshot.ts');
    const seed=3201, settings=preset(0,seed);
    const flat=()=>{
      const land=terrain(seed,settings);
      return {...land,features:[],walkable:(x,z)=>Math.hypot(x,z)<land.base-.5,swimmable:()=>false,height:()=>1};
    };
    let sim=ecosystem(seed,flat(),settings);
    const [animal,other]=sim.state.creatures;
    Object.assign(animal,{x:0,z:0,hunger:.8,thirst:0,fatigue:0,rethink:0,nocturnal:false,action:'walk',memory:{},cooldown:100});
    Object.assign(animal.genes,{diet:'plant',fins:false,wings:0,arms:false});
    sim.state.creatures=[animal];
    const near={x:2,z:0,amount:.8,age:0}, farther={x:-3.1,z:0,amount:.8,age:0};
    sim.state.food=[near,farther];
    sim.step(.05,1);
    assert.equal(animal.action,'eat');
    assert.deepEqual(animal.target,{x:2,z:0});
    near.amount=0;
    animal.x=1.6;
    sim.step(.05,1);
    assert.ok(foodExperience(animal.memory,near,sim.state.elapsed)<0);
    Object.assign(animal,{x:-2.8,rethink:0});
    sim.step(.05,1);
    assert.ok(foodExperience(animal.memory,farther,sim.state.elapsed)>0);
    assert.equal(foodExperience(other.memory,near,sim.state.elapsed),0,'Experiences are individual');
    const snapshot=JSON.parse(JSON.stringify({version:4,seed,settings,born:0,saved:1,state:sim.state}));
    assert.ok(valid(snapshot));
    sim=ecosystem(seed,flat(),settings,snapshot.state);
    const [loaded]=sim.state.creatures;
    Object.assign(loaded,{x:0,z:0,rethink:0});
    sim.state.food[0].amount=.8;
    sim.step(.05,1);
    assert.deepEqual(loaded.target,{x:-3.1,z:0},'An experienced individual chooses a different viable plant');
    const now=sim.state.elapsed;
    rememberSite(loaded.memory,'riskSites',farther,1,now);
    loaded.rethink=0;
    sim.step(.05,1);
    assert.deepEqual(loaded.target,{x:2,z:0},'Remembered danger can change the destination');
    assert.equal(knownRisk(other.memory,farther,now),0);
    assert.equal(knownRisk(loaded.memory,farther,now+241),0);
    for(let i=0;i<12;i++)rememberSite(loaded.memory,'riskSites',{x:i*3,z:4},.7,now+i);
    assert.equal(loaded.memory.riskSites.length,6);
    const broken=JSON.parse(JSON.stringify(snapshot));
    broken.state.creatures[0].memory.riskSites=[{x:0,z:0,time:0,value:4}];
    assert.equal(valid(broken),false);
    console.log('Individual learning passed: successful and empty food trips, independent decisions, saved memory, risk and forgetting.');
  }
  {
    const {humanMotion,motionFrame}=await server.ssrLoadModule('/src/human-motion.ts');
    const cases=[
      ['sleep',{action:'sleep'}],['eat',{action:'eat'}],['angry',{action:'contest',moving:true}],
      ['cry',{gesture:{kind:'grief'}}],['sad',{gesture:{kind:'grief'},adult:true}],
      ['laugh',{action:'play'}],['dance',{action:'celebrate'}],['scold',{gesture:{kind:'warning'}}],
      ['flee',{action:'flee',moving:true}],['run',{action:'hunt',moving:true}],
      ['climb',{action:'climb',perch:1}],['chop',{action:'build'}],['kill',{gesture:{kind:'kill'}}],
      ['fight',{action:'contest'}],['walk',{action:'walk',moving:true}],['hide',{action:'hide',hidden:true}],
    ];
    const frames=new Set();
    for(const [kind,state] of cases){
      assert.equal(humanMotion({action:'walk',moving:false,...state},!state.adult),kind);
      frames.add(JSON.stringify(motionFrame(kind,1.4,2,0)));
    }
    assert.equal(frames.size,cases.length,'All requested motions have a distinct pose');
    const {applyForm,archetypeByName}=await server.ssrLoadModule('/src/bestiary.ts');
    const seed=2713,settings={...preset(0,seed),disasters:0};
    const flat={...terrain(seed,settings),features:[{type:'rock',x:0,z:0,height:2,radius:.7,yaw:0,tint:0}],
      walkable:(x,z)=>Math.hypot(x,z)<12&&Math.hypot(x,z)>.72,swimmable:()=>false,height:()=>1};
    const sim=ecosystem(seed,flat,settings);
    const [child,hunter,parent]=sim.state.creatures;
    for(const c of [child,parent])applyForm(c.genes,archetypeByName('初期人類'),1);
    applyForm(hunter.genes,archetypeByName('ライオン'),1);
    Object.assign(child,{x:.9,z:1.15,age:0,health:1,hunger:.1,stress:.5,rethink:0,parents:[parent.id]});
    Object.assign(parent,{x:2.9,z:1.15,age:250,health:1,hunger:.1,rethink:0,action:'walk'});
    Object.assign(hunter,{x:-3,z:0,health:1,action:'hunt',peer:child.id,rethink:100,target:{x:-3,z:0}});
    sim.state.creatures=[child,parent,hunter];
    sim.step(.05,1);
    assert.equal(child.action,'hide','A threatened child seeks the far side of a rock');
    assert.equal(parent.gesture?.kind,'warning','A nearby parent calls a threatened child');
    Object.assign(child,{x:child.target.x,z:child.target.z,rethink:4});
    sim.step(.05,1);
    assert.equal(child.hidden,true);
    hunter.peer=undefined;
    child.health=0;
    sim.step(.05,1);
    assert.equal(parent.gesture?.kind,'grief','A nearby parent reacts to a loss');
    console.log('Human actions passed: 16 distinct poses, seeking cover, warning and grief.');
  }
  {
    const {applyForm,archetypeByName}=await server.ssrLoadModule('/src/bestiary.ts');
    const {inFormation}=await server.ssrLoadModule('/src/civilization.ts');
    const seed=8821, settings={...preset(0,seed),disasters:0};
    const flat=()=>({...terrain(seed,settings),features:[{type:'rock',x:5,z:0,height:1,radius:.5,yaw:0,tint:0}],
      walkable:(x,z)=>Math.hypot(x,z)<17,swimmable:()=>false,height:()=>1});
    const setup=()=>{
      const sim=ecosystem(seed,flat(),settings);
      const st=sim.state;
      st.creatures=st.creatures.slice(0,9);
      for(const [i,c] of st.creatures.entries()){
        const type=i<5?'文明人':['シカ','イノシシ','ウシ','ニワトリ'][i-5];
        applyForm(c.genes,archetypeByName(type),1);
        Object.assign(c,{x:i<5?Math.cos(i*1.257)*2:9,z:i<5?Math.sin(i*1.257)*2:(i-5)*1.2,
          species:i<5?0:i-4,health:1,age:330,stress:0,hunger:.36,thirst:0,fatigue:0,cooldown:100,rethink:0,action:'walk',memory:{}});
        if(i>=5)c.rethink=100;
        c.target={x:c.x,z:c.z};
      }
      st.nextId=20;
      st.species=st.creatures.filter((c,i)=>i===0||i>=5).map(c=>({id:c.species,key:'fixture-'+c.species,
        name:'test',born:0,ancestor:null,peak:1,...(c.species===0?{tools:0,weapons:0}:{})}));
      st.nests=[{id:0,x:0,z:2,species:0,strength:1,built:0,level:2},{id:1,x:0,z:-2,species:0,strength:1,built:0,level:2}];
      st.nextNest=2;
      const town={id:0,x:0,z:0,species:0,founded:0,store:.6,fence:1,custom:'dance',wildlifeChecked:0};
      st.settlements.push(town);
      return {sim,st,town};
    };
    const {sim,st,town}=setup();
    const hunters=st.creatures.slice(0,5), [leader]=hunters, quarry=st.creatures[5];
    town.leader=leader.id;
    town.order={kind:'hunt',target:quarry.id,until:100,party:hunters.slice(0,4).map(c=>c.id)};
    sim.step(.05,1);
    assert.ok(!town.order?.launched,'Four hunters cannot launch a hunt');
    town.order={kind:'hunt',target:quarry.id,until:100,party:hunters.map(c=>c.id)};
    sim.step(.05,1);
    assert.ok(town.order?.launched,'Five nearby adults can launch together');
    assert.ok(inFormation(hunters,town,4.5));
    assert.equal(quarry.health,1,'No strike yet while the party is far from the quarry');
    hunters.forEach((c,i)=>Object.assign(c,{x:quarry.x-1,z:quarry.z+i*.65,action:'hunt',peer:quarry.id,rethink:10}));
    hunters[4].x=1;
    sim.step(.05,1);
    assert.equal(quarry.health,1,'A separated party cannot damage prey');
    hunters[4].x=quarry.x-1;
    sim.step(.05,1);
    assert.ok(quarry.health<1,'A coordinated party may strike when all five are near its prey');
    const {sim:farm,st:stock,town:pen}=setup();
    const [farmer]=stock.creatures, pig=stock.creatures[6], cow=stock.creatures[7], hen=stock.creatures[8];
    Object.assign(farmer,{x:pig.x-.45,z:pig.z,action:'herd',peer:pig.id,rethink:10,target:{x:pig.x,z:pig.z}});
    farm.step(.05,1);
    assert.equal(pig.pen,pen.id,'A caught wild boar belongs to the village pen');
    assert.equal(archetypeByName('ブタ').id,pig.genes.form);
    Object.assign(cow,{id:16,x:2,z:0,pen:pen.id,productAt:0,hunger:.1});
    Object.assign(hen,{id:18,x:2,z:1,pen:pen.id,productAt:0,hunger:.1});
    farm.step(.05,1);
    assert.equal(pen.produce?.egg,1);
    assert.equal(pen.produce?.milk,1);
    assert.ok(pen.store>.7);
    const {sim:escape,st:world}=setup();
    const person=world.creatures[0], bear=world.creatures[5];
    applyForm(bear.genes,archetypeByName('クマ'),1);
    Object.assign(person,{x:8,z:6,rethink:10});
    Object.assign(bear,{x:10,z:6,action:'walk',peer:undefined,rethink:10});
    escape.step(.05,1);
    assert.ok(['hide','flee'].includes(person.action),'A bear prompts retreat before it starts hunting');
    console.log('Civilization passed: bear avoidance, five-person rendezvous, pig capture, eggs and milk.');
  }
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
        assert.ok(c.flying||c.perch!==undefined||land.walkable(c.x,c.z,bodyRadius(c.genes))||(c.genes.fins&&land.swimmable(c.x,c.z)),'Creature must stay on walkable ground (or water with fins)');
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
    for(const c of sim.state.creatures)assert.ok(c.genes.fins&&c.genes.legs===0?land.swimmable(c.x,c.z):land.walkable(c.x,c.z),'Founders must start on walkable ground (fish in water)');
  });
  console.log('Determinism, all presets, collisions, resources, eight autonomous actions and snapshot round trip passed.');

  // Old saves seed the guide from their retained species; pruned species keep their records.
  const {rememberSpecies,nextSpeciesId}=await server.ssrLoadModule('/src/species-archive.ts');
  const guideSettings=preset(0,99);
  const guideSave=JSON.parse(JSON.stringify(ecosystem(99,terrain(99,guideSettings),guideSettings).state));
  delete guideSave.speciesArchive;
  const guide=ecosystem(99,terrain(99,guideSettings),guideSettings,guideSave).state.speciesArchive;
  assert.equal(guide.length,guideSave.species.length);
  assert.ok(guide.every(entry=>entry.genes));
  const sample=guide.find(entry=>entry.id===guideSave.species[0].id);
  const dead={...guideSave.species[0],extinct:45};
  rememberSpecies(guide,dead);
  assert.equal(sample.extinct,45);
  assert.ok(sample.genes);
  const removed={...dead,id:400,name:'過去の種族'};
  rememberSpecies(guide,removed);
  assert.equal(nextSpeciesId(guide),401);
  const roundTrip=JSON.parse(JSON.stringify(guideSave));
  assert.ok(roundTrip.speciesArchive.some(entry=>entry.id===400&&entry.extinct===45));
  console.log('Species guide records seed from legacy state and retain extinct entries and IDs.');

  // Scarcity-driven relocations retain their old nest, which another species may claim.
  const {foodRegrowth}=await server.ssrLoadModule('/src/territory.ts');
  assert.ok(foodRegrowth({amount:.05},1)<foodRegrowth({amount:.5},1));
  assert.ok(foodRegrowth({amount:.5},1)<.0042);
  const territorySettings=preset(0,19);
  const territoryLand=terrain(19,territorySettings);
  const territory=ecosystem(19,territoryLand,territorySettings);
  const [host, guest]=[territory.state.creatures[0],territory.state.creatures.find(c=>c.species!==territory.state.creatures[0].species)];
  assert.ok(guest);
  const oldSite={x:host.x,z:host.z};
  const freshSite=territory.state.creatures.find(c=>Math.hypot(c.x-host.x,c.z-host.z)>7&&territoryLand.walkable(c.x,c.z,.5));
  assert.ok(freshSite);
  const oldNest={...oldSite,id:0,species:host.species,built:0,strength:1,scarcity:60};
  territory.state.nests=[oldNest];
  territory.state.nextNest=1;
  territory.state.creatures=[host,guest];
  Object.assign(host,{x:freshSite.x,z:freshSite.z,action:'relocate',movingNest:0,target:{x:freshSite.x,z:freshSite.z},rethink:10});
  Object.assign(guest,{...oldSite,action:'sleep',target:oldSite,rethink:10});
  territory.step(.075,1);
  assert.ok(territory.state.history.log.some(e=>e.type==='relocation'&&e.id===host.id));
  assert.ok(territory.state.history.log.some(e=>e.type==='nestReuse'&&e.species===guest.species));
  assert.equal(oldNest.species,guest.species);
  assert.ok(territory.state.nests.some(n=>n.id===1&&n.species===host.species));
  const restoredNests=JSON.parse(JSON.stringify(territory.state)).nests;
  assert.equal(restoredNests[0].species,guest.species);

  Object.assign(host,{x:oldNest.x+.9,z:oldNest.z,action:'contest',peer:guest.id,rethink:10});
  Object.assign(guest,{health:.001,action:'sleep',rethink:10});
  territory.step(.075,1);
  assert.equal(territory.state.history.log.filter(e=>e.type==='death'&&e.id===guest.id&&e.cause==='territory').length,1);
  assert.equal(territory.state.history.deaths,1);
  assert.ok(!territory.state.creatures.some(c=>c.id===guest.id));
  console.log('Wild nests relocate and transfer ownership; a fatal contest is recorded once; food regrows more slowly.');

  const {makeNature}=await server.ssrLoadModule('/src/nature.ts');
  const {environment:weatherAt}=await server.ssrLoadModule('/src/environment.ts');
  const {snowPack,MAX_TERRAIN_MARKS}=await server.ssrLoadModule('/src/weathering.ts');
  {
    const settings={...preset(0,56),disasters:0};
    const land=terrain(56,settings);
    const sim=ecosystem(56,land,settings);
    const weather=makeNature(land,settings,sim.state,()=>1,()=>{});
    const env=weatherAt(56,settings,0);
    sim.state.rainRunoff=179.6;
    weather.tick(1,{...env,rain:.8,temperature:10});
    const erosion=sim.state.landMarks[0];
    assert.equal(erosion.kind,'erosion');
    assert.ok(land.height(erosion.x,erosion.z)<land.baseHeight(erosion.x,erosion.z));
    sim.state.disaster={kind:'eruption',x:4,z:3,radius:5,started:0,until:1};
    sim.state.elapsed=2;
    weather.tick(1,env);
    const lava=sim.state.landMarks.at(-1);
    assert.equal(lava.kind,'lava');
    assert.ok(land.height(lava.x,lava.z)>land.baseHeight(lava.x,lava.z));
    const restored=terrain(56,settings,0,JSON.parse(JSON.stringify(sim.state.landMarks)));
    assert.equal(restored.height(erosion.x,erosion.z),land.height(erosion.x,erosion.z));
    const original=terrain(56,settings);
    for(let x=-land.half;x<land.half;x+=.5)for(let z=-land.half;z<land.half;z+=.5)
      assert.equal(restored.swimmable(x,z),original.swimmable(x,z));
    for(let i=0;i<MAX_TERRAIN_MARKS+3;i++){
      sim.state.disaster={kind:'wildfire',x:i,z:0,radius:4,started:0,until:1};
      weather.tick(1,env);
    }
    assert.equal(sim.state.landMarks.length,MAX_TERRAIN_MARKS);
    const packed=snowPack(0,200,{snow:.8,temperature:-2,rain:0});
    assert.ok(packed>.3&&snowPack(packed,120,{snow:0,temperature:9,rain:.8})<packed);
  }
  console.log('Rain reshapes terrain; volcanic marks persist; snow accumulates and melts.');

  // ---- Phase 3: 遺伝・突然変異・繁殖・世代交代・個体数の上限・旧セーブの移行 ----
  const {random}=await server.ssrLoadModule('/src/world.ts');
  const {inherit,mutationChance,numericGenes,geneticDistance}=await server.ssrLoadModule('/src/genetics.ts');
  const {populationLimit,lifeOf,capacity}=await server.ssrLoadModule('/src/ecosystem.ts');
  const {migrate,valid,readable}=await server.ssrLoadModule('/src/snapshot.ts');
  const founders=ecosystem(77,terrain(77,preset(0,77)),preset(0,77)).state.creatures;
  const [mother,father]=founders.filter(c=>c.genes.diet==='plant');

  // 同じ体型・血統でも、水適応の値だけで水中と陸上の利点が逆転する。
  const {habitatEfficiency}=await server.ssrLoadModule('/src/ecosystem.ts');
  for(const seed of [17,51,92]){
    const settings=preset(0,seed);
    const land=terrain(seed,settings);
    const base=ecosystem(seed,land,settings).state;
    const landPoint=base.creatures[0];
    const waterPoint=Array.from({length:31},(_,x)=>Array.from({length:31},(_,z)=>({x:x-15,z:z-15})))
      .flat().find(p=>land.swimmable(p.x,p.z)&&land.height(p.x,p.z)<-.2);
    assert.ok(waterPoint);
    function trial(point,aquatic){
      const saved=structuredClone(base);
      const c=saved.creatures[0];
      Object.assign(c,{x:point.x,z:point.z,genes:{...c.genes,fins:true,aquatic},action:'walk',
        hunger:.3,fatigue:.1,moving:true,rethink:20,target:{x:point.x,z:point.z}});
      saved.creatures=[c];
      const sim=ecosystem(seed,land,settings,saved);
      sim.step(.075,1);
      assert.equal(c.genes.aquatic,aquatic,'Habitat does not modify a living creature’s genes');
      assert.equal(c.genes.fins,true);
      return c.hunger;
    }
    assert.ok(trial(waterPoint,.9)<trial(waterPoint,.1),'Strong swimmers use less energy in water');
    assert.ok(trial(landPoint,.9)>trial(landPoint,.1),'Strong swimmers use more energy on land');
    assert.equal(habitatEfficiency({...mother.genes,fins:false,aquatic:.9},false),1);
  }
  console.log('Habitat trade-offs reverse between water and land without mutating genomes.');

  // 遺伝の再現性：同じ両親・同じシードなら同じ子。違うシードなら違う子。
  const childA=inherit(mother.genes,father.genes,random(4242),mutationChance(8));
  assert.deepEqual(childA,inherit(mother.genes,father.genes,random(4242),mutationChance(8)),'Inheritance must be reproducible');
  assert.notDeepEqual(childA.genes,inherit(mother.genes,father.genes,random(4243),mutationChance(8)).genes);
  // 子の遺伝子はすべて有効範囲内。突然変異がなければ各遺伝子は親の値の近くにある。
  for(let i=0;i<400;i++){
    const {genes}=inherit(mother.genes,father.genes,random(i),mutationChance(100));
    for(const [key,[min,max]] of Object.entries(numericGenes))assert.ok(genes[key]>=min&&genes[key]<=max,key);
    assert.ok([2,4].includes(genes.eyes)&&[2,4,6].includes(genes.legs)&&['plant','mixed','meat'].includes(genes.diet));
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
    let peak=0, capPeak=0;
    for(let i=0;i<20*800;i++){
      sim.step(.075,Math.cos(i/4000)*.5+.5);
      // 小さな生き物は食べる量が少ないため、混み具合は食べる量の合計で比べる（段階11の図鑑）。
      const n=sim.state.creatures.length; peak=Math.max(peak,sim.state.creatures.reduce((sum,c)=>sum+foodDemand(c.genes),0));
      if(i%400===0)capPeak=Math.max(capPeak,capacity(sim.state,settings));
      assert.ok(n<=populationLimit(sim.state),'Population must stay under the current island limit');
      if(i%400===0)for(const c of sim.state.creatures){
        assert.ok(c.flying||c.perch!==undefined||land.walkable(c.x,c.z,bodyRadius(c.genes))||(c.genes.fins&&land.swimmable(c.x,c.z)),'Newborns must stay on walkable ground (or water with fins)');
        assert.ok(c.health>=0&&c.health<=1&&c.age>=0);
        if(c.generation>1){assert.equal(c.parents.length,2);assert.ok(c.parents.every(p=>ids.has(p)),'Parents must have existed');}
        ids.add(c.id);
      }
      for(const c of sim.state.creatures)ids.add(c.id);
    }
    const h=sim.state.history;
    assert.ok(h.births>0&&h.deaths>0,`${biomes[b]}: births ${h.births}, deaths ${h.deaths}`);
    assert.ok(h.generation>=3,`${biomes[b]}: generation ${h.generation}`);
    // 収容力は季節や植物の量で上下するため、期間中のいちばん大きい収容力と比べる。
    assert.ok(peak<=Math.max(capPeak*1.3,20),`${biomes[b]}: peak food demand ${peak}, capacity ${capPeak}`);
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
    elapsed:7200,food:old.food,creatures:old.creatures.map(({generation,parents,offspring,cooldown,stuck,best,species,...c})=>({...c,age:7200,fertility:0}))}};
  assert.ok(readable(legacy)&&!valid(legacy));
  const migrated=migrate(legacy);
  assert.ok(valid(migrated),'Migrated snapshot must be valid');
  assert.equal(migrated.version,4);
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

  // 版2 → 版4：昼夜の長さだけを1時間にし（2026-12-02 オーナー依頼の一度だけの例外）、種族を割り当てる。生き物と記録はそのまま。
  const strip=(st)=>{const {species,nests,nextNest,...rest}=st;return {...rest,creatures:rest.creatures.map(({species,...c})=>c)};};
  const v2={version:2,seed:777,settings:{...preset(6,777)},born:1764600000000,saved:1764640000000,
    state:strip(JSON.parse(JSON.stringify(continued.state)))};
  assert.equal(v2.settings.day,24);
  assert.ok(readable(v2)&&!valid(v2));
  const v4=migrate(v2);
  assert.ok(valid(v4));
  assert.equal(v4.version,4);assert.equal(v4.settings.day,1);
  assert.deepEqual({...v4.settings,day:24},v2.settings,'Only the day length changes');
  assert.deepEqual(strip(v4.state),v2.state,'Creatures, generations and history are kept');
  assert.ok(v4.state.species.length>0&&v4.state.nests.length===0);
  assert.equal(v2.version,2);assert.equal(v2.settings.day,24,'Migration must not modify the original');
  assert.deepEqual(migrate(v4),v4,'The 1-hour day is applied only once');
  const v3={...v2,version:3,settings:{...v2.settings,day:24}};
  assert.equal(migrate(v3).settings.day,24,'Version 3 worlds keep their chosen day length');
  assert.ok(valid(migrate(v3)));
  // ---- 段階1：季節・天候・植物の生活環 ----
  const {environment,yearLength,weatherSpan,seasonalTemperature,worldAge}=await server.ssrLoadModule('/src/environment.ts');
  const {PLANT_LIFE}=await server.ssrLoadModule('/src/ecosystem.ts');
  const forest={...preset(0,51),day:1};
  assert.deepEqual(environment(51,forest,12345),environment(51,forest,12345),'Weather must be reproducible');
  const shortDay={...forest,day:1};
  assert.deepEqual(worldAge(shortDay,0),{days:0,hours:0,minutes:0});
  assert.deepEqual(worldAge(shortDay,1800),{days:0,hours:12,minutes:0});
  assert.deepEqual(worldAge(shortDay,3599),{days:0,hours:23,minutes:59});
  assert.deepEqual(worldAge(shortDay,3600),{days:1,hours:0,minutes:0});
  assert.deepEqual(worldAge({...forest,day:24},90000),{days:1,hours:1,minutes:0});
  const year=yearLength(forest);
  assert.equal(year,16*3600);
  const summer=seasonalTemperature(forest,year*.375), winter=seasonalTemperature(forest,year*.875);
  assert.ok(summer>forest.temperature+5&&winter<forest.temperature-5,`seasons ${summer} / ${winter}`);
  assert.equal(environment(51,forest,year*.1).season,'春');assert.equal(environment(51,forest,year*.4).season,'夏');
  assert.equal(environment(51,forest,year*.6).season,'秋');assert.equal(environment(51,forest,year*.9).season,'冬');
  const flat={...forest,seasons:0};
  assert.equal(seasonalTemperature(flat,year*.375),flat.temperature,'No seasonal change when 季節変化 is 0');
  const tally=(settings,seed)=>{const t={};for(let i=0;i<400;i++){const e=environment(seed,settings,(i+.5)*weatherSpan(settings));t[e.weather]=(t[e.weather]||0)+1;}return t;};
  const ice=tally({...preset(3,52),day:1},52), desert=tally({...preset(2,53),day:1},53), jungle=tally({...preset(5,54),day:1},54);
  assert.ok(!ice.rain&&!ice.storm&&ice.snow>0,`ice weather ${JSON.stringify(ice)}`);
  assert.ok(!jungle.snow&&(jungle.rain??0)+(jungle.storm??0)>(desert.rain??0)+(desert.storm??0),'Humid worlds rain more than deserts');
  for(let i=0;i<200;i++){const e=environment(55,forest,i*137.3);assert.ok(e.intensity>=0&&e.intensity<=1&&e.growth>=0&&e.snowCover>=0&&e.snowCover<=1);}
  // 植物は育ち、種で広がり、寿命や食べ尽くしで枯れて入れ替わる。上限を超えない。
  {
    const seed=61, settings={...preset(6,seed),day:1}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    const start=new Set(sim.state.food.map(f=>`${f.x},${f.z}`));
    let maxPlants=0;
    for(let i=0;i<48000*1.2;i++){sim.step(.075,.6);maxPlants=Math.max(maxPlants,sim.state.food.length);}
    const now=sim.state.food;
    assert.ok(now.some(f=>!start.has(`${f.x},${f.z}`)),'Seedlings must sprout');
    assert.ok([...start].some(k=>!now.some(f=>`${f.x},${f.z}`===k)),'Some plants must wither');
    assert.ok(maxPlants<=320&&now.every(f=>(f.water?land.swimmable(f.x,f.z):land.walkable(f.x,f.z))&&f.amount>=0&&f.amount<=1&&(f.age??0)<PLANT_LIFE*1.6));
    assert.ok(sim.state.creatures.length>0);
  }
  // ---- 段階2：2本脚・腕・ヒレ ----
  {
    const base={...mother.genes,form:undefined,legs:4,fins:false,arms:false,aquatic:.9};
    let bipeds=0, finned=0, sixes=0;
    for(let i=0;i<3000;i++){
      const {genes}=inherit(base,{...base},random(70000+i),mutationChance(100));
      if(genes.legs===2)bipeds++; if(genes.legs===6)sixes++; if(genes.fins)finned++;
      assert.equal(genes.arms,genes.legs===2,'Arms appear exactly on upright two-legged bodies');
    }
    assert.ok(bipeds>0&&sixes>0&&finned>0,`body mutations ${bipeds}/${sixes}/${finned}`);
    let dryFins=0;
    for(let i=0;i<3000;i++)if(inherit({...base,aquatic:.2},{...base,aquatic:.2},random(80000+i),mutationChance(100)).genes.fins&&!false)dryFins++;
    assert.ok(dryFins<finned/4,'Fins arise mainly in water-adapted lineages');
    // ヒレを持つ個体は水中を泳いで藻を食べ、ヒレのない個体は水に入らない。
    const seed=8801, settings=preset(7,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    sim.state.creatures.forEach((c,i)=>{c.genes.form=undefined;if(i%2===0){c.genes.fins=true;c.genes.aquatic=.95;}});
    let swum=false;
    for(let i=0;i<8000;i++){
      sim.step(.075,.6);
      for(const c of sim.state.creatures){
        if(land.height(c.x,c.z)<-.14&&!c.flying){assert.ok(c.genes.fins,'Only finned creatures may enter the water');swum=true;}
      }
    }
    assert.ok(swum,'Finned creatures should swim');
    assert.ok(sim.state.food.some(f=>f.water),'Algae must grow in the water');
  }
  // ---- 段階3：種族・巣・子育て ----
  {
    const {speciesKey,speciesName,describe}=await server.ssrLoadModule('/src/species.ts');
    assert.equal(speciesName(3,99),speciesName(3,99),'Species names are reproducible');
    assert.equal(describe('plant-2-1'),'2本脚・草食・ヒレ');
    // 新しい種族は突然変異しだいなので、突然変異率を高めた世界で確かめる。
    const seed=5306, settings={...preset(6,seed),mutation:60}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    const st=sim.state;
    assert.ok(st.creatures.every(c=>st.species.find(x=>x.id===c.species)?.key===speciesKey(c.genes)),'Founders belong to the species of their body plan');
    let sawFollow=false, sawNest=false, sawSpecies=false, sawExtinct=false, peakNests=0;
    for(let i=0;i<48000*2;i++){
      sim.step(.075,Math.cos(i/4000)*.5+.5);
      if(i%300===0){
        for(const c of st.creatures){
          const sp=st.species.find(x=>x.id===c.species);
          assert.ok(sp&&sp.extinct===undefined&&sp.key===speciesKey(c.genes),'Every creature belongs to a living species of its body plan');
          if(c.action==='follow'){sawFollow=true;assert.ok(c.parents.includes(c.peer),'Juveniles follow their own parent');}
        }
        peakNests=Math.max(peakNests,st.nests.length);
      }
    }
    sawNest=peakNests>0;
    sawSpecies=st.species.some(x=>x.born>0);
    sawExtinct=st.species.some(x=>x.extinct!==undefined);
    assert.ok(sawFollow&&sawNest&&sawSpecies&&sawExtinct,`follow ${sawFollow}, nests ${peakNests}, new species ${sawSpecies}, extinct species ${sawExtinct}`);
    assert.ok(peakNests<=24&&st.nests.every(n=>land.walkable(n.x,n.z)&&n.strength>0&&n.strength<=1));
    assert.ok(st.species.filter(x=>x.born>0).every(x=>x.ancestor!==null||x.arrived!==undefined),'New species record their ancestor (or arrived from outside)');
    const ids=st.species.map(x=>x.id);assert.equal(new Set(ids).size,ids.length);
  }
  // ---- 段階4：道具・住居・集落 ----
  {
    const {speciesKey,speciesName}=await server.ssrLoadModule('/src/species.ts');
    const seed=6200, settings=preset(6,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    // 腕のない初期個体だけの世界では、道具も住居も生まれない。
    const plain=ecosystem(seed,land,settings);
    for(let i=0;i<8000;i++)plain.step(.075,.6);
    assert.ok(plain.state.species.every(x=>x.tools===undefined),'No tools without arms');
    assert.ok(plain.state.nests.every(n=>(n.level??1)<2),'No dwellings without a tool-using species');
    // 知能の高い2本脚の種族は、道具を見つけ、住居を建て、集落をつくる。
    for(const c of st.creatures){c.genes.form=undefined;c.genes.diet='plant';c.genes.legs=2;c.genes.arms=true;c.genes.intelligence=.8+((c.id*.37)%.15);c.genes.social=.7;}
    st.species=[{id:0,key:speciesKey(st.creatures[0].genes),name:speciesName(0,seed),born:0,ancestor:null,peak:14}];
    for(const c of st.creatures)c.species=0;
    let sowed=0;
    for(let i=0;i<48000;i++){
      const before=st.food.length;
      sim.step(.075,Math.cos(i/4000)*.5+.5);
      if(st.creatures.some(c=>c.action==='sow'))sowed+=Math.max(0,st.food.length-before);
    }
    assert.ok(st.species[0].tools!==undefined,'A clever two-legged species discovers tools');
    const homes=st.nests.filter(n=>(n.level??1)>=2);
    assert.ok(homes.length>=3,`dwellings ${homes.length}`);
    // 集落は住人が減ると無人になることもあるため、1時間のうちに生まれたことと、残っている集落の状態を確かめる。
    const towns=(st.settlements??[]).filter(t=>t.abandoned===undefined);
    assert.ok((st.settlements??[]).length>=1,'A settlement forms around clustered dwellings');
    for(const t of towns)assert.ok(st.nests.filter(n=>n.species===t.species&&(n.level??1)>=2&&Math.hypot(n.x-t.x,n.z-t.z)<9).length>=2);
    assert.ok(st.food.filter(f=>!f.water&&st.settlements.some(t=>Math.hypot(f.x-t.x,f.z-t.z)<6.5)).length>0,'Plants grow around the settlement');
    assert.ok(st.creatures.length<=populationLimit(st));
    // 住む者がいなくなった集落は無人になる。
    st.creatures=[];
    sim.step(.075,.5);
    assert.ok((st.settlements??[]).every(t=>t.abandoned!==undefined),'Settlements without people are abandoned');
  }
  // ---- 段階5：閉じていた間の時間経過 ----
  {
    const {catchUpPlan,CATCHUP_DT,CATCHUP_MAX,duration}=await server.ssrLoadModule('/src/catchup.ts');
    assert.deepEqual(catchUpPlan(5000),{seconds:0,steps:0,skipped:0},'Short absences are not fast-forwarded');
    const half=catchUpPlan(30*60*1000);
    assert.equal(half.seconds,1800);assert.equal(half.steps,Math.ceil(1800/CATCHUP_DT));assert.equal(half.skipped,0);
    const long=catchUpPlan(9*3600*1000);
    assert.equal(long.seconds,CATCHUP_MAX);assert.equal(long.skipped,9*3600-CATCHUP_MAX);
    assert.deepEqual(catchUpPlan(NaN),{seconds:0,steps:0,skipped:0});assert.deepEqual(catchUpPlan(-1000),{seconds:0,steps:0,skipped:0});
    assert.equal(duration(4800),'1時間20分');assert.equal(duration(3600),'1時間');assert.equal(duration(20),'1分');
    // 保存した世界を早送りしても、生態系の決まりは保たれる。
    for(const b of [0,1,3]){
      const seed=9300+b, settings=preset(b,seed), land=terrain(seed,settings), first=ecosystem(seed,land,settings);
      for(let i=0;i<4000;i++)first.step(.075,.6);
      const saved=JSON.parse(JSON.stringify(first.state));
      const resumed=ecosystem(seed,land,settings,saved);
      const plan=catchUpPlan(3600*1000);
      const before=saved.elapsed, birthsBefore=saved.history.births;
      for(let i=0;i<plan.steps;i++){
        resumed.step(CATCHUP_DT,.6);
        if(i%200===0)for(const c of resumed.state.creatures){
          assert.ok(c.flying||c.perch!==undefined||land.walkable(c.x,c.z,bodyRadius(c.genes))||(c.genes.fins&&land.swimmable(c.x,c.z)));
          assert.ok(c.health>=0&&c.health<=1&&c.hunger>=0&&c.hunger<=1);
        }
      }
      assert.ok(Math.abs(resumed.state.elapsed-before-plan.steps*CATCHUP_DT)<1e-6);
      assert.ok(resumed.state.history.births>birthsBefore,'Life goes on while away');
      assert.ok(resumed.state.creatures.length<=populationLimit(resumed.state));
    }
  }
  // ---- 段階6：木の成長と枯死・災害 ----
  {
    const {TREE_SOLID,SNAG_TIME}=await server.ssrLoadModule('/src/nature.ts');
    const seed=6602, settings={...preset(0,seed),disasters:100}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const rocks=land.features.filter(f=>f.type==='rock').length;
    const startIds=new Set(st.trees.map(t=>t.id));
    assert.equal(st.trees.length,land.features.filter(f=>f.type==='tree').length,'Trees start from the terrain');
    // 一部の木を寿命間近にして、枯れて倒れることを確かめる。
    st.trees.slice(0,3).forEach(t=>{t.age=t.life-30;});
    const old=st.trees.slice(0,3).map(t=>t.id);
    const kinds=new Set();let sapling=false,solidSapling=false;
    for(let i=0;i<48000*2.5;i++){
      sim.step(.075,Math.cos(i/4000)*.5+.5);
      if(st.disaster)kinds.add(st.disaster.kind);
      if(i%500===0){
        for(const e of st.history.log)if(e.type==='disaster')kinds.add(e.disaster);
        for(const t of st.trees){if(!startIds.has(t.id)){sapling=true;if(t.growth>=TREE_SOLID)solidSapling=true;}}
        const standing=st.trees.filter(t=>t.growth>=TREE_SOLID).length;
        assert.equal(land.obstacles.length,rocks+standing,'Obstacles are rocks plus standing trees');
        for(const c of st.creatures)assert.ok(c.flying||c.perch!==undefined||land.walkable(c.x,c.z,bodyRadius(c.genes))||(c.genes.fins&&land.swimmable(c.x,c.z)),'Creatures never end up inside a tree');
        for(const f of st.food)if(!f.water)assert.ok(land.walkable(f.x,f.z),'No plant inside a tree');
      }
    }
    assert.ok(old.every(id=>!st.trees.some(t=>t.id===id)),'Old trees die and fall');
    assert.ok(sapling&&solidSapling,'Saplings sprout and grow into trees');
    assert.ok(kinds.size>=1,`disasters ${[...kinds]}`);
    assert.ok(st.trees.every(t=>t.dead===undefined||st.elapsed-t.dead<SNAG_TIME+2));
    // 山火事は周りの木を焼き、雨で消える。洪水は低い土地の植物を傷める。
    const s2={...preset(0,6601),disasters:0}, l2=terrain(6601,s2), w2=ecosystem(6601,l2,s2), st2=w2.state;
    const target=st2.trees.find(t=>t.growth>=1);
    st2.disaster={kind:'wildfire',x:target.x,z:target.z,radius:1,started:st2.elapsed,until:st2.elapsed+300};
    for(let i=0;i<1600;i++)w2.step(.075,.6);
    assert.ok(st2.trees.some(t=>t.burnt),'Wildfire burns trees');
    const lows=st2.food.filter(f=>!f.water&&l2.height(f.x,f.z)<.5);
    st2.disaster={kind:'flood',x:0,z:0,radius:l2.half,started:st2.elapsed,until:st2.elapsed+600};
    lows.forEach(f=>f.amount=1);
    for(let i=0;i<1600;i++)w2.step(.075,.6);
    assert.ok(lows.length===0||lows.some(f=>f.amount<.95),'Floods damage plants on low ground');
    // 災害の頻度0では起きない。
    const calm=ecosystem(6602,terrain(6602,{...preset(4,6602),disasters:0}),{...preset(4,6602),disasters:0});
    for(let i=0;i<20000;i++)calm.step(.075,.6);
    assert.ok(!calm.state.history.log.some(e=>e.type==='disaster')&&!calm.state.disaster);
  }
  // ---- 段階7：遺伝的な種の分岐・卵・病気 ----
  {
    const {twoGroups,SPECIATION}=await server.ssrLoadModule('/src/species.ts');
    const {oviparous,INCUBATION}=await server.ssrLoadModule('/src/ecosystem.ts');
    // 旧データの遺伝子（免疫なし）も遺伝・距離の計算で扱える。
    const legacyGenes={...mother.genes};delete legacyGenes.immunity;
    const kid=inherit(legacyGenes,father.genes,random(5),mutationChance(8)).genes;
    assert.ok(kid.immunity>=0&&kid.immunity<=1&&Number.isFinite(geneticDistance(legacyGenes,father.genes)));
    // 2平均法は、遺伝子も場所も離れた2つの集団を分ける。
    const base=ecosystem(7701,terrain(7701,preset(0,7701)),preset(0,7701)).state.creatures[1];
    const groupA=Array.from({length:6},(_,i)=>({...base,id:100+i,x:-8+i*.3,z:-8,genes:{...base.genes,speed:.6,fur:.1,head:.1,body:.1,tail:.3,cold:.1}}));
    const groupB=Array.from({length:5},(_,i)=>({...base,id:200+i,x:8+i*.3,z:8,genes:{...base.genes,speed:1.9,fur:.9,head:.9,body:.9,tail:.9,cold:.9}}));
    const [big,small]=twoGroups([...groupA,...groupB],17);
    assert.equal(big.length,6);assert.ok(small.every(c=>c.id>=200),'Separated populations are told apart');
    // Force the preconditions for speciation without depending on unrelated ecosystem balance.
    const splitSettings=preset(0,7701);
    const splitWorld=ecosystem(7701,terrain(7701,splitSettings),splitSettings);
    splitWorld.state.creatures=[...groupA,...groupB].map(c=>{
      const fraction=c.id<200?.25:.75;
      const genes={...base.genes};
      for(const [key,[min,max]] of Object.entries(numericGenes))genes[key]=min+(max-min)*fraction;
      return {...c,genes,age:lifeOf(genes)*.4,hunger:.1,thirst:.1,health:1,action:'sleep',
        memory:{},moving:false,rethink:200,target:{x:c.x,z:c.z}};
    });
    splitWorld.state.nextId=300;
    for(let i=0;i<1210;i++)splitWorld.step(.075,1);
    const splitSpecies=splitWorld.state.species.find(s=>s.ancestor===base.species&&s.born>0);
    assert.ok(splitSpecies,'A species splits when two adult groups diverge');
    assert.ok(splitWorld.state.creatures.some(c=>c.species===splitSpecies.id));
    // 長時間の運転で卵が産まれて孵る。感染と回復は別の条件で確認する。
    const seed=7703, settings={...preset(0,seed),mutation:30}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const laid=new Set();let hatched=0;
    for(let i=0;i<48000*3;i++){
      const before=new Set(st.eggs.map(e=>e.id));
      sim.step(.075,Math.cos(i/4000)*.5+.5);
      for(const e of st.eggs){laid.add(e.id);assert.ok(e.warmth<=1&&st.species.some(s=>s.id===e.species));}
      for(const id of before)if(!st.eggs.some(e=>e.id===id)&&st.creatures.some(c=>c.id===id))hatched++;
      if(i%100===0)for(const c of st.creatures){
        if(c.sick)assert.ok(c.sick>0&&c.sick<=1&&!c.immune);
        assert.ok(c.genes.immunity>=0&&c.genes.immunity<=1);
      }
      assert.ok(st.creatures.length+st.eggs.length<=populationLimit(st));
    }
    assert.ok(laid.size>0&&hatched>0,`eggs laid ${laid.size}, hatched ${hatched}`);
    assert.ok([...laid].every(id=>id<st.nextId),'Eggs reserve unique ids');
    const clinic=ecosystem(seed,terrain(seed,settings),{...settings,disasters:0});
    const patients=clinic.state.creatures;
    const initial=patients[0];
    for(const patient of patients){
      Object.assign(patient,{x:initial.x,z:initial.z,species:initial.species,target:{x:initial.x,z:initial.z},
        health:1,hunger:.1,thirst:.1,rethink:100,action:'sleep',cooldown:100});
      patient.genes.immunity=0;
    }
    initial.genes.immunity=1;
    initial.sick=.42;
    let transmission=false;
    for(let i=0;i<840;i++){
      clinic.step(.075,1);
      transmission ||= patients.slice(1).some(c=>c.sick!==undefined);
    }
    assert.ok(transmission,'Prolonged exposure can transmit disease');
    assert.ok(initial.immune>0&&initial.sick===undefined,'A resistant individual recovers and acquires immunity');
    assert.ok(st.creatures.every(c=>st.species.find(s=>s.id===c.species)?.extinct===undefined));
    // 卵は親がいないと寒さで冷え、孵らない。
    const cold={...preset(3,7790),disasters:0}, cl=terrain(7790,cold), cw=ecosystem(7790,cl,cold);
    const mom=cw.state.creatures[0];
    cw.state.eggs=[{x:mom.x+9,z:mom.z+9,id:cw.state.nextId++,genes:{...mom.genes},parents:[-1,-2],generation:2,species:99,laid:0,hatch:cw.state.elapsed+1e6,warmth:.2,nocturnal:false}];
    for(let i=0;i<4000;i++)cw.step(.075,.5);
    assert.equal(cw.state.eggs.filter(e=>e.species===99).length,0,'Unattended eggs chill in the cold');
    assert.ok(oviparous({...mom.genes,shell:.9})&&!oviparous({...mom.genes,shell:.1,scales:.1}));
  }
  // ---- 段階8：飛行・木登り・経路探索 ----
  {
    const {makeGrid,findPath}=await server.ssrLoadModule('/src/path.ts');
    const {canFly,canClimb}=await server.ssrLoadModule('/src/ecosystem.ts');
    const {speciesKey,describe}=await server.ssrLoadModule('/src/species.ts');
    // 壁を回り込む道筋を見つけ、壁を横切らない。行き止まりの目的地には近い開いたマスへ向かう。
    const wall=(x,z)=>!(Math.abs(x)<.5&&z<6);
    const route=findPath(makeGrid(10,wall),{x:-4,z:0},{x:4,z:0});
    assert.ok(route&&route.length>=2&&route.at(-1).x===4);
    let prev={x:-4,z:0};
    for(const p of route){for(let k=0;k<=20;k++){const x=prev.x+(p.x-prev.x)*k/20, z=prev.z+(p.z-prev.z)*k/20;if(Math.hypot(x,z)<9.5)assert.ok(wall(x,z)||Math.abs(x)<.8,'Path goes around the wall');}prev=p;}
    assert.equal(findPath(makeGrid(10,()=>false),{x:0,z:0},{x:3,z:3}),undefined);
    // 能力の判定。
    assert.ok(canFly({...mother.genes,wings:.9,size:.6})&&!canFly({...mother.genes,wings:.9,size:1.2})&&!canFly({...mother.genes,wings:.1}));
    assert.ok(canClimb({...mother.genes,form:undefined,arms:true,fins:false})&&!canClimb({...mother.genes,form:undefined,arms:true,fins:true}));
    assert.ok(speciesKey({...mother.genes,form:undefined,wings:.9}).endsWith('-w')&&describe(speciesKey({...mother.genes,wings:.9})).includes('翼'));
    // 翼のある小さな個体は飛び、空中では水や木の上でもよく、降りるときは通れる地面に降りる。木登りする個体は木に登る。
    const seed=8800, settings={...preset(0,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const flyer=st.creatures[0], climber=st.creatures[1];
    Object.assign(flyer.genes,{form:undefined,wings:.9,size:.6});Object.assign(climber.genes,{form:undefined,arms:true,legs:2,fins:false,strength:.8,size:.6});
    let flew=0, perched=0, routed=0;
    for(let i=0;i<20000;i++){
      sim.step(.075,Math.cos(i/4000)*.5+.5);
      for(const c of st.creatures){
        if(c.flying){flew++;assert.ok(canFly(c.genes)&&Math.hypot(c.x,c.z)<land.half);}
        if(c.perch!==undefined){perched++;assert.ok(canClimb(c.genes)&&st.trees.some(t=>t.id===c.perch&&t.dead===undefined&&Math.hypot(t.x-c.x,t.z-c.z)<.01));}
        if(c.path)routed++;
      }
    }
    assert.ok(flew>0&&perched>0&&routed>0,`flew ${flew}, perched ${perched}, routed ${routed}`);
    // 保存して読み込んでも、飛行・木登り・経路の状態はそのまま続けられる。
    const copy=JSON.parse(JSON.stringify(st)), again=ecosystem(seed,land,settings,copy);
    for(let i=0;i<400;i++)again.step(.075,.5);
    assert.ok(again.state.creatures.length>0);
  }
  // ---- 段階9：集落どうしの交流と文化 ----
  {
    const {tie,CUSTOMS}=await server.ssrLoadModule('/src/ecosystem.ts');
    const {speciesKey,speciesName}=await server.ssrLoadModule('/src/species.ts');
    // 交流の成り行きは世界ごとに違うため、いくつかの世界を順に試し、贈り物・略奪・風習の広まりがそろうまで続ける（不変条件はどの世界でも確かめる）。
    let seed,settings,land,sim,st,celebrated=0,minTie=0,rose=0;
    for(const trial of [9908,9912,9916]){
      seed=trial;settings={...preset(6,seed),disasters:0};land=terrain(seed,settings);sim=ecosystem(seed,land,settings);st=sim.state;
      // 2つの種族の集落を離れた場所に置く。片方（雑食・攻撃的）は蓄えがない。
      const spots=[];for(let x=-12;x<=12;x++)for(let z=-12;z<=12;z++)if(land.walkable(x,z,.6))spots.push({x,z});
      const A=spots.reduce((b,p)=>p.x+p.z<b.x+b.z?p:b), B=spots.filter(p=>Math.hypot(p.x-A.x,p.z-A.z)>12&&Math.hypot(p.x-A.x,p.z-A.z)<20).sort((a,b)=>b.x+b.z-(a.x+a.z))[0];
      st.creatures.forEach((c,i)=>{
        const side=i%2;Object.assign(c.genes,{form:undefined,legs:2,arms:true,intelligence:.85,social:.8,curiosity:.8,diet:side?'mixed':'plant',aggression:side?.9:.2,fins:false,wings:0});c.species=side;
        const home=side?B:A, p=spots.filter(q=>Math.hypot(q.x-home.x,q.z-home.z)<5&&Math.hypot(q.x-home.x,q.z-home.z)>1.2)[i%7*3]??home;
        c.x=p.x+.3;c.z=p.z+.3;c.hunger=.1;c.thirst=.1;c.fatigue=.1;
      });
      st.species=[0,1].map(id=>({id,key:speciesKey(st.creatures.find(c=>c.species===id).genes),name:speciesName(id,seed),born:0,ancestor:null,peak:10,tools:0}));
      st.nests=[];let nid=0;
      for(const [t,sp] of [[A,0],[B,1]])for(let j=0;j<3;j++)st.nests.push({id:nid++,species:sp,x:t.x+Math.cos(j*2.1)*2.5,z:t.z+Math.sin(j*2.1)*2.5,strength:1,built:0,level:2});
      st.nextNest=nid;
      st.settlements.splice(0,st.settlements.length,{id:0,species:0,x:A.x,z:A.z,founded:0,store:.9,motif:.1,custom:'dance',festival:150},{id:1,species:1,x:B.x,z:B.z,founded:0,store:0,motif:.6,custom:'stones'});
      let last=0;
      for(let i=0;i<24000;i++){
        sim.step(.075,.2);
        for(const c of st.creatures){if(c.action==='celebrate')celebrated++;assert.ok(c.visit===undefined||st.settlements.some(t=>t.id===c.visit));}
        const [a,b]=st.settlements, v=tie(a,b);minTie=Math.min(minTie,v);if(v>last+.2)rose++;last=v;
        assert.equal(v,tie(b,a),'Relations are symmetric');
        for(const t of st.settlements)assert.ok((t.store??0)>=0&&(t.store??0)<=1&&CUSTOMS.includes(t.custom));
      }
      const [ta,tb]=st.settlements;
      if(celebrated>0&&minTie<0&&rose>0&&(ta.trades??0)>0&&(ta.custom!=='dance'||tb.custom!=='stones'))break;
    }
    const [a,b]=st.settlements;
    assert.ok(celebrated>0,'Residents join their festival');
    assert.ok(minTie<0,'A raid sours relations');
    assert.ok(rose>0&&(a.trades??0)>0,'Gifts bring settlements together');
    assert.ok(a.custom!=='dance'||b.custom!=='stones','A custom spreads between settlements');
    // 保存して読み込んでも、関係と文化は続く。
    const copy=JSON.parse(JSON.stringify(st)), again=ecosystem(seed,land,settings,copy);
    for(let i=0;i<400;i++)again.step(.075,.2);
    assert.equal(again.state.settlements[0].custom,a.custom);
  }
  // ---- 段階10：開拓・洞穴・武器と焼いた肉 ----
  {
    const {MAX_FRONTIER,MAX_REACH,MAX_LOBES,validLobes:validLobesAt}=await server.ssrLoadModule('/src/world.ts');
    const {populationLimit,lifeOf,MAX_POPULATION:limit0,POPULATION_CAP}=await server.ssrLoadModule('/src/ecosystem.ts');
    const {speciesKey,speciesName}=await server.ssrLoadModule('/src/species.ts');
    // 古い保存データの一様な広がりは、元の島の形をそのまま保ち、縁でつながる。
    const seed=10100, settings={...preset(6,seed),disasters:0};
    const plain=terrain(seed,settings), wide=terrain(seed,settings,4);
    assert.equal(wide.half,plain.half+4);assert.equal(terrain(seed,settings,99).half,plain.half+MAX_FRONTIER);
    for(let i=0;i<200;i++){const a=i*.7, r=(i%10)/10*plain.half;assert.equal(wide.height(Math.cos(a)*r,Math.sin(a)*r),plain.height(Math.cos(a)*r,Math.sin(a)*r));}
    for(let i=0;i<36;i++){const a=i/36*Math.PI*2, b=plain.half;assert.ok(Math.abs(wide.height(Math.cos(a)*(b-.01),Math.sin(a)*(b-.01))-wide.height(Math.cos(a)*(b+.01),Math.sin(a)*(b+.01)))<.05);}
    assert.ok(Array.from({length:72},(_,i)=>i/72*Math.PI*2).some(a=>wide.walkable(Math.cos(a)*(plain.half+2),Math.sin(a)*(plain.half+2))),'New land is walkable');
    assert.ok(!plain.walkable(plain.half+2,0));
    // v0.17：切り開かれた方角だけ土地が張り出し、島はいびつに広がる。
    {
      const lobed=terrain(seed,settings,0,[],[{a:0,w:.5,h:6}]);
      assert.ok(lobed.half>plain.half+4&&lobed.half<=plain.half+MAX_REACH);
      assert.ok(lobed.edgeAt(0)>plain.half+4&&Math.abs(lobed.edgeAt(Math.PI)-plain.half)<1e-6,'Only the cleared direction grows');
      for(let i=0;i<200;i++){const a=i*.7, r=(i%10)/10*plain.half;assert.equal(lobed.height(Math.cos(a)*r,Math.sin(a)*r),plain.height(Math.cos(a)*r,Math.sin(a)*r));}
      assert.ok([-.1,0,.1].some(a=>lobed.inside(Math.cos(a)*(plain.half+3),Math.sin(a)*(plain.half+3))));
      assert.ok(!lobed.inside(-(plain.half+3),0));
      assert.ok(lobed.outerArea>0&&lobed.landArea()>plain.landArea());
      assert.equal(terrain(seed,settings,0,[],[{a:1,w:.6,h:99}]).edgeAt(1)<=plain.half+MAX_REACH+1e-6,true);
    }
    // 住める数の上限は陸地の広さに比例し、40〜POPULATION_CAP体。
    assert.equal(populationLimit({landArea:10}),limit0);assert.equal(populationLimit({landArea:1e9}),POPULATION_CAP);
    assert.ok(populationLimit({landArea:terrain(seed,currentPreset(6,seed)).landArea()})>=80,'A 72m island holds about twice the old 40');
    // 島の縁で空腹の個体は、その方角への開拓の圧力を高める。
    {
      const land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
      const c=st.creatures.find(c=>!c.genes.fins&&!c.flying);
      let spot;for(let i=0;i<720&&!spot;i++){const a=i/720*Math.PI*2, r=land.half-2;if(land.walkable(Math.cos(a)*r,Math.sin(a)*r))spot={x:Math.cos(a)*r,z:Math.sin(a)*r};}
      Object.assign(c,spot,{hunger:.97,age:lifeOf(c.genes)*.3});
      for(let i=0;i<40;i++){c.hunger=.97;sim.step(.075,.6);}
      assert.ok(st.claims.some(v=>v>0),'Hungry creatures at the shore push the frontier');
    }
    // 圧力が溜まると、その方角に土地が張り出し、新しい土地に草花と苗木が届き、住める数の上限も増える。
    {
      const land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state, base=land.half, foods=st.food.length, limit=populationLimit(st), area=st.landArea;
      const grow=()=>{const n=st.landGrowth??0;st.lastClaim=-1e9;for(let i=0;i<60&&(st.landGrowth??0)===n;i++){st.claims[0]=1e6;sim.step(.075,.6);}};
      grow();
      assert.equal(st.landGrowth,1);assert.equal(st.lobes.length,1);assert.ok(land.half>base&&land.edgeAt(Math.PI)<=base+1e-6);
      assert.ok(st.food.length>foods&&st.food.some(f=>Math.hypot(f.x,f.z)>base),'Plants reach the new land');
      assert.ok(st.history.log.some(e=>e.type==='frontier'));assert.ok(st.landArea>area&&populationLimit(st)>=limit);
      for(let i=0;i<4000;i++)sim.step(.075,.6);
      for(const c of st.creatures)assert.ok(c.flying||c.perch!==undefined||land.walkable(c.x,c.z,bodyRadius(c.genes))||(c.genes.fins&&land.swimmable(c.x,c.z)));
      // 保存から読み込むと、元の広さの地形でも開拓した形に合わせる。
      const restoredLand=terrain(seed,settings), again=ecosystem(seed,restoredLand,settings,JSON.parse(JSON.stringify(st)));
      assert.equal(restoredLand.half,land.half);again.step(.075,.6);
      // 壊れた張り出しの記録は捨て、元の島として読み込む。
      const broken=JSON.parse(JSON.stringify(st));broken.lobes=[{a:0,w:-1,h:3}];
      const brokenLand=terrain(seed,settings);ecosystem(seed,brokenLand,settings,broken);assert.equal(brokenLand.half,base);
      for(let i=0;i<60;i++)grow();
      assert.ok(land.edgeAt(0)-land.ring<=MAX_REACH+1e-6&&st.lobes.length<=MAX_LOBES,'Land stops growing at the limit');
      // マスターモードの開拓は速く、島の縁から MASTER_REACH まで広がる（通常モードは MAX_REACH のまま）。
      const {MASTER_REACH}=await server.ssrLoadModule('/src/world.ts');
      const mland=terrain(seed,settings,0,[],[],MASTER_REACH), minit=ecosystem(seed,mland,settings).state;minit.master={scale:1};
      const msim=ecosystem(seed,mland,settings,JSON.parse(JSON.stringify(minit))), mst=msim.state;
      for(let k=0;k<60;k++){const n=mst.landGrowth??0;mst.lastClaim=-1e9;for(let i=0;i<60&&(mst.landGrowth??0)===n;i++){mst.claims[0]=1e6;msim.step(.075,.6);}}
      assert.ok(mland.edgeAt(0)-mland.ring>MAX_REACH+1&&mland.edgeAt(0)-mland.ring<=MASTER_REACH+1e-6,'Master mode clears land farther');
      assert.ok(validLobesAt(mst.lobes,MASTER_REACH)&&!validLobesAt(mst.lobes,MAX_REACH),'Master lobes are valid only with the master reach');
    }
    // P13-02：マスターモードの広いフィールド。元の島はそのまま、外側に新しい地形がなめらかに続く。
    {
      const {makeField,clampScale,performanceScale,CHUNK,CHUNK_RES,CHUNK_CACHE,SEAM,SURFACES}=await server.ssrLoadModule('/src/field.ts');
      const fseed=13020, fsettings=currentPreset(6,fseed), island=terrain(fseed,fsettings,0,[],[{a:1,w:.4,h:5}]);
      const field=makeField(fseed,fsettings,island,100), again=makeField(fseed,fsettings,island,100);
      assert.ok(Math.abs(field.radius-island.half*10)<1e-9,'100x area means 10x radius');
      assert.equal(clampScale(5000),1000);assert.equal(clampScale(-3),1);assert.equal(clampScale(NaN),1);
      assert.ok([performanceScale(2,2),performanceScale(4,4),performanceScale(16,12)].every(n=>n>=50&&n<=1000));
      for(let i=0;i<300;i++){
        const a=i*.37, r=(i%30)/30*island.half, x=Math.cos(a)*r, z=Math.sin(a)*r;
        if(field.inIsland(x,z))assert.equal(field.height(x,z),island.baseHeight(x,z),'The original island is kept');
        assert.equal(field.height(x*8,z*8),again.height(x*8,z*8),'The field is reproducible');
      }
      // 継ぎ目：縁の内外で高さが連続し、つなぎの幅の中で段差がない。
      for(let i=0;i<72;i++){
        const a=i/72*Math.PI*2, e=island.edgeAt(a);
        let last=field.height(Math.cos(a)*(e-.05),Math.sin(a)*(e-.05));
        for(let d=0;d<=SEAM+4;d+=.25){const h=field.height(Math.cos(a)*(e+d),Math.sin(a)*(e+d));assert.ok(Math.abs(h-last)<.6,`No step at the seam (${a.toFixed(2)}, ${d})`);last=h;}
      }
      // チャンク：必要なものだけ作り、覚える数には上限がある。
      const c=field.chunk(3,-2);assert.equal(c.heights.length,(CHUNK_RES+1)**2);assert.equal(c.surface.length,CHUNK_RES**2);
      assert.equal(c.heights[0],Math.fround(field.height(3*CHUNK,-2*CHUNK)));assert.ok(c.surface.every(v=>v<SURFACES.length));
      assert.equal(field.chunk(3,-2),c,'Chunks are cached');
      for(let i=0;i<CHUNK_CACHE+40;i++)field.chunk(100+i,0);
      assert.ok(field.cached()<=CHUNK_CACHE,'Chunk memory is bounded');
      const near=field.chunksAround(0,0,100);assert.ok(near.length>0&&near.every(q=>Math.hypot((q.cx+.5)*CHUNK,(q.cz+.5)*CHUNK)<100+CHUNK*1.5));
      assert.ok(field.chunkCount()>near.length);
      // 地表：水・陸・島の種類がそろい、外縁は海で終わる。
      const kinds=new Set();for(let i=0;i<4000;i++){const a=i*2.399, r=Math.sqrt(i/4000)*field.radius;kinds.add(field.surfaceAt(Math.cos(a)*r,Math.sin(a)*r));}
      assert.ok(kinds.has('island')&&(kinds.has('lake')||kinds.has('sea'))&&kinds.size>=5,`Varied surfaces: ${[...kinds]}`);
      assert.ok(field.height(field.radius-1,0)<-3,'The field ends in a cliff to the sea');
    }
    // P13-03／04：島の外の地域個体群（統計的な生命活動）と、島との出入り。
    {
      const {makeField}=await server.ssrLoadModule('/src/field.ts');
      const {makeRegions,validRegions,genesOf}=await server.ssrLoadModule('/src/regions.ts');
      const {populationLimit:limitOf}=await server.ssrLoadModule('/src/ecosystem.ts');
      const rseed=13030, rsettings=currentPreset(6,rseed), rland=terrain(rseed,rsettings), rsim=ecosystem(rseed,rland,rsettings);
      for(let i=0;i<400;i++)rsim.step(.075,.6);
      const rfield=makeField(rseed,rsettings,rland,100), regions=makeRegions(rseed,rsettings,rfield);
      assert.ok(regions.regionCount()>50);
      const run=(r,minutes,limit=limitOf(rsim.state))=>{const until=r.state.t+minutes*60;while(!r.advance(rsim,until,limit,1e9));};
      run(regions,1);
      assert.ok(regions.totals().creatures>0,'Island species settle the bordering regions');
      run(regions,240);
      const t=regions.totals(), st=regions.state.stats;
      assert.ok(t.creatures>0&&t.regions>3,'Populations live and spread over several regions');
      assert.ok(st.births>0&&st.deaths>0,'Births and deaths continue outside the island');
      for(const c of regions.state.cells)for(const p of c.pops){assert.ok(p.n>=0&&Number.isFinite(p.n));assert.ok(p.g.every(v=>v>=0&&v<=1));assert.ok(regions.speciesOf(p.s));}
      assert.ok(validRegions(regions.state));
      // 保存から続きを作ると同じ状態になる。壊れた保存は捨てて新しく始める。
      const copy=makeRegions(rseed,rsettings,rfield,JSON.parse(JSON.stringify(regions.state)));
      assert.equal(copy.totals().creatures,t.creatures);assert.equal(copy.state.t,regions.state.t);
      assert.equal(makeRegions(rseed,rsettings,rfield,{v:1,t:0,cells:'x'}).state.cells.length,0);
      // 島が混み合うと縁の個体が外へ出て、空いていると外から入ってくる（数と遺伝子は保たれる）。
      const before=rsim.state.creatures.length, out=st.emigrants;
      run(regions,10,before);
      assert.ok(regions.state.stats.emigrants>out&&rsim.state.creatures.length<before,'A crowded island sends emigrants out');
      rsim.state.creatures.splice(0,Math.floor(rsim.state.creatures.length*.7));
      const few=rsim.state.creatures.length, inn=regions.state.stats.immigrants;
      run(regions,10,Math.ceil(few/.5));
      assert.ok(regions.state.stats.immigrants>inn&&rsim.state.creatures.length>few,'An emptier island receives immigrants');
      const newcomer=rsim.state.creatures[rsim.state.creatures.length-1];
      assert.ok(rsim.state.species.some(sp=>sp.id===newcomer.species&&sp.extinct===undefined),'Immigrant species are known on the island');
      for(let i=0;i<200;i++)rsim.step(.075,.6);
      // 収容上限の倍率（P13-04）：密度を上げると、同じ時間でより多く住める。
      const dense=makeRegions(rseed,rsettings,rfield,undefined,10), sparse=makeRegions(rseed,rsettings,rfield,undefined,1);
      run(dense,360,999);run(sparse,360,999);
      assert.ok(dense.totals().creatures>sparse.totals().creatures*1.5,`Density raises the carrying capacity (${dense.totals().creatures} vs ${sparse.totals().creatures})`);
      assert.equal(genesOf(rsim.state.creatures[0].genes,new Array(27).fill(.5)).diet,rsim.state.creatures[0].genes.diet);
      // 高速シミュレーション（P13-05）：地域を30秒刻みで進めても、5秒刻みと結果がほぼ同じ。
      {
        const base=JSON.stringify(regions.state), fine=makeRegions(rseed,rsettings,rfield,JSON.parse(base)), coarse=makeRegions(rseed,rsettings,rfield,JSON.parse(base));
        const to=fine.state.t+3*3600, lim=limitOf(rsim.state);
        while(!fine.advance(rsim,to,lim,1e9,undefined,5));while(!coarse.advance(rsim,to,lim,1e9,undefined,30));
        const a=fine.totals().creatures, b=coarse.totals().creatures;
        assert.ok(Math.abs(a-b)<=Math.max(10,a*.25),`Coarse steps keep the outcome (${a} vs ${b})`);
      }
      const {islandStep,regionStep,frameBudget,speedMeter,SPEEDS}=await server.ssrLoadModule('/src/master-speed.ts');
      assert.equal(islandStep(1),.075);assert.equal(islandStep(1000),.35);assert.equal(regionStep(1000),30);assert.ok(frameBudget(Infinity)>frameBudget(1));
      assert.ok(SPEEDS.includes(0)&&SPEEDS.includes(1000)&&SPEEDS.includes(Infinity));
      const m=speedMeter();m.add(0,0);m.add(1000,50);assert.equal(m.get(),50);
      // 自動のフィールド：小さなフィールドでは生き物がすぐ縁に届き、広げる合図になる。広いフィールドの始めはまだ届かない。
      const small=makeRegions(rseed,rsettings,makeField(rseed,rsettings,rland,5));
      run(small,90,Math.ceil(rsim.state.creatures.length/.95));assert.ok(small.atEdge(),'Creatures reach the edge of a small field');
      const wide=makeRegions(rseed,rsettings,makeField(rseed,rsettings,rland,1000));
      run(wide,1);assert.ok(!wide.atEdge(),'A wide field is not filled at once');
      // 管理画面の集計（P13-07）：島と外の合計、履歴は上限を超えると間引いて全期間を保つ。
      const {worldStats,addHistory,validHistory,HISTORY_MAX}=await server.ssrLoadModule('/src/master-stats.ts');
      const ws=worldStats(rsim.state,rsettings,regions);
      assert.equal(ws.total,ws.island+ws.outer);assert.equal(ws.island,rsim.state.creatures.length);assert.ok(ws.species>0&&ws.births>=rsim.state.history.births);
      assert.ok(Object.values(ws).every(Number.isFinite));
      const hist=[];for(let i=0;i<HISTORY_MAX*3;i++)addHistory(hist,{t:i*120,total:i,species:1,civ:0});
      assert.ok(hist.length<=HISTORY_MAX&&hist[0].t===0&&hist[hist.length-1].t===(HISTORY_MAX*3-1)*120,'History keeps the whole span within its limit');
      assert.ok(validHistory(hist));assert.ok(!validHistory([{t:'x'}]));
      addHistory(hist,{t:0,total:1,species:1,civ:0});assert.equal(hist[hist.length-1].t,(HISTORY_MAX*3-1)*120,'Older points are ignored');
      // 世界の分岐（P13-08）：環境の条件だけを範囲内で変え、元の世界は変えない。
      const {branchSnapshot,BRANCH_FIELDS}=await server.ssrLoadModule('/src/master-branch.ts');
      const source={version:4,seed:rseed,settings:{...rsettings},born:1,saved:2,state:JSON.parse(JSON.stringify(rsim.state))}, keep=JSON.stringify(source);
      const branch=branchSnapshot(source,'WORLD_001',{temperature:999,food:10,water:5},5000);
      assert.equal(JSON.stringify(source),keep,'The source world is unchanged');
      assert.equal(branch.settings.temperature,50);assert.equal(branch.settings.food,10);assert.equal(branch.settings.water,rsettings.water,'Terrain fields cannot change');
      assert.ok(!BRANCH_FIELDS.includes('water')&&!BRANCH_FIELDS.includes('size'));
      assert.equal(branch.born,5000);assert.deepEqual(branch.state.master.branch,{from:'WORLD_001',at:rsim.state.elapsed});
      assert.equal(branch.state.creatures.length,rsim.state.creatures.length);
      // Roblox用の書き出し（P13-09）：仕様どおりのファイルがそろい、地形はチャンクに分かれ、ZIP として読める。
      const {buildExport,EXPORT_FORMAT}=await server.ssrLoadModule('/src/export.ts');
      const {makeZip,crc32}=await server.ssrLoadModule('/src/zip.ts');
      const exported={...source,state:{...JSON.parse(JSON.stringify(rsim.state)),master:{scale:100,regions:regions.state}}};
      const files=buildExport(exported,rland,'WORLD_TEST',regions,0), manifest=JSON.parse(files.get('manifest.json'));
      assert.equal(manifest.format,EXPORT_FORMAT);assert.equal(manifest.worldId,'WORLD_TEST');assert.equal(manifest.seed,rseed);
      for(const f of ['species.json','creatures.json','populations.json','lineage.json','settlements.json','buildings.json','civilization.json','vegetation.json','history.json'])assert.ok(files.has(f),f);
      assert.equal(manifest.chunk.count,manifest.chunk.index.length);assert.ok(manifest.chunk.count>50);
      const first=JSON.parse(files.get(manifest.chunk.index[0].file));assert.equal(first.heights.length,manifest.chunk.heightSamples);assert.equal(first.surface.length,manifest.chunk.surfaceCells);
      assert.equal(JSON.parse(files.get('creatures.json')).length,rsim.state.creatures.length);
      const sp=JSON.parse(files.get('species.json'));assert.ok(sp.length>0&&sp.every(s=>typeof s.id==='number'&&(s.model===null||s.model.startsWith('mt.creature.'))));
      assert.ok(JSON.parse(files.get('populations.json')).length>0);
      const zip=makeZip(files), view=new DataView(zip.buffer,zip.byteOffset,zip.byteLength), end=zip.length-22;
      assert.equal(view.getUint32(end,true),0x06054b50);assert.equal(view.getUint16(end+10,true),files.size,'ZIP lists every file');
      assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926,'CRC-32 matches the standard check value');
    }
    // 大規模世界 Phase 2：生態系タイル。島と同じ生態系を区画ごとに動かし、個体は縁で島やタイルの間を移る。
    {
      const {makeField}=await server.ssrLoadModule('/src/field.ts');
      const {makeWorldTiles,tileIdBase}=await server.ssrLoadModule('/src/world-tiles.ts');
      const {tileLand,TILE}=await server.ssrLoadModule('/src/tile-land.ts');
      const {MASTER_REACH}=await server.ssrLoadModule('/src/world.ts');
      const {makeRegions}=await server.ssrLoadModule('/src/regions.ts');
      const wseed=14020, wsettings=currentPreset(0,wseed), wland=terrain(wseed,wsettings,0,[],[],MASTER_REACH);
      const winit=ecosystem(wseed,wland,wsettings).state;winit.master={scale:20,auto:false};
      const wsim=ecosystem(wseed,wland,wsettings,winit), wfield=makeField(wseed,wsettings,wland,20);
      const island={get state(){return wsim.state;},walkable:(x,z,r)=>wland.walkable(x,z,r),swimmable:(x,z)=>wland.swimmable(x,z),inIsland:(x,z)=>wfield.inIsland(x,z),edgeAt:a=>wland.edgeAt(a)};
      // タイルの地形：島の上は歩けず、フィールドの高さと同じ。
      const tl=tileLand(wfield,wsettings,1,0);
      assert.equal(tl.half,TILE/2);assert.equal(tl.height(3,4),wfield.height(3+tl.origin.x,4+tl.origin.z));
      for(let i=0;i<200;i++){const x=(i%20-10)*2.3,z=(Math.floor(i/20)-5)*4.6;if(wfield.inIsland(x+tl.origin.x,z+tl.origin.z))assert.ok(!tl.walkable(x,z),'The island belongs to the island ecosystem');}
      const world=makeWorldTiles(wseed,wsettings,wfield,island);
      for(let i=0;i<9000;i++){wsim.step(.35,.6);world.advance(wsim.state.elapsed,.6,1e9);}
      const census=world.census();
      assert.ok(world.stats.moves>0&&census.tiles>0,'Creatures move from the island into tiles');
      assert.ok(census.creatures>0,'Life continues outside the island as individuals');
      const ids=new Set();
      for(const c of wsim.state.creatures){assert.ok(!ids.has(c.id));ids.add(c.id);}
      for(const t of world.tiles.values()){
        assert.ok(t.sim.state.tile&&t.sim.state.speciesArchive===wsim.state.speciesArchive,'Tiles share the species records with the island');
        for(const c of t.sim.state.creatures){
          assert.ok(!ids.has(c.id),'Creature ids are unique across the world');ids.add(c.id);
          assert.ok(c.flying||c.perch!==undefined||t.land.walkable(c.x,c.z,.05)||t.land.swimmable(c.x,c.z),'Tile creatures stay on their land');
          assert.ok(t.sim.state.species.some(s=>s.id===c.species),'Tiles know the species of their creatures');
        }
      }
      assert.ok(tileIdBase(0,0)!==tileIdBase(0,1)&&tileIdBase(-5,3)>0);
      // 保存と復元：タイルの個体はそのまま戻る。
      const saved=JSON.parse(JSON.stringify(world.snapshot())), again=makeWorldTiles(wseed,wsettings,wfield,island,saved);
      assert.equal(again.census().creatures,census.creatures);assert.equal(again.tiles.size,world.tiles.size);
      // 統計の地域個体群から個体を受け取る（移行）。
      const regions=makeRegions(wseed,wsettings,wfield);
      const until=regions.state.t+7200;while(!regions.advance(wsim,until,999,1e9));
      const fresh=makeWorldTiles(wseed,wsettings,wfield,island);
      fresh.adoptRegions(regions.state);
      assert.ok(fresh.stats.fromRegions>0&&fresh.census().creatures===fresh.stats.fromRegions,'Regional populations become individuals in tiles');
    }
    // 洞穴：寒い世界で力の強い4本脚の個体が丘の斜面に洞穴を掘り、中で眠る。
    {
      const cold={...preset(3,10200),disasters:0}, land=terrain(10200,cold), sim=ecosystem(10200,land,cold), st=sim.state;
      for(const c of st.creatures)Object.assign(c.genes,{form:undefined,strength:.9,legs:4,fins:false,wings:0});
      let sleptInCave=0;
      for(let i=0;i<30000;i++){
        sim.step(.075,Math.cos(i/4000)*.5+.5);
        if(i%50===0)for(const c of st.creatures)if(c.action==='sleep'&&!c.moving&&st.caves.some(v=>v.progress>=1&&Math.hypot(v.x-c.x,v.z-c.z)<1.2))sleptInCave++;
      }
      const done=st.caves.filter(v=>v.progress>=1);
      assert.ok(done.length>0,'Caves are dug');assert.ok(sleptInCave>0,'Creatures sleep in caves');
      for(const v of st.caves)assert.ok(land.height(v.x,v.z)>=.7&&v.strength>0&&v.strength<=1&&v.progress<=1);
      assert.ok(st.caves.length<=10);
    }
    // 人間：道具を使う雑食の2本脚が、木と石で武器を作り、仕留めた獲物を集落のたき火で焼いて食べる。
    {
      const land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
      const spots=[];for(let x=-12;x<=12;x++)for(let z=-12;z<=12;z++)if(land.walkable(x,z,.6))spots.push({x,z});
      const A=spots.reduce((b,p)=>p.x+p.z<b.x+b.z?p:b);
      st.creatures.forEach((c,i)=>{
        const human=i<8;
        Object.assign(c.genes,{form:undefined},human?{legs:2,arms:true,intelligence:.85,social:.8,diet:'mixed',aggression:.6,fins:false,wings:0,strength:.7}:{diet:'plant',legs:4,arms:false,intelligence:.3,wings:0,fins:false});
        c.species=human?0:1;c.hunger=.4;
        if(human){const p=spots.filter(q=>Math.hypot(q.x-A.x,q.z-A.z)<5&&Math.hypot(q.x-A.x,q.z-A.z)>1.2)[i*3]??A;c.x=p.x+.3;c.z=p.z+.3;}
      });
      st.species=[0,1].map(id=>({id,key:speciesKey(st.creatures.find(c=>c.species===id).genes),name:speciesName(id,seed),born:0,ancestor:null,peak:10,...(id===0?{tools:0}:{})}));
      st.nests=[];for(let j=0;j<3;j++)st.nests.push({id:j,species:0,x:A.x+Math.cos(j*2.1)*2.5,z:A.z+Math.sin(j*2.1)*2.5,strength:1,built:0,level:2});st.nextNest=3;
      st.settlements.splice(0,st.settlements.length,{id:0,species:0,x:A.x,z:A.z,founded:0,store:.2,motif:.1,custom:'dance'});
      let roasting=0;
      for(let i=0;i<24000;i++){
        sim.step(.075,.6);
        for(const c of st.creatures){
          if(c.action==='cook'&&c.meat)roasting++;
          if(c.action==='hunt'&&c.species===0&&c.peer!==undefined)assert.notEqual(st.creatures.find(p=>p.id===c.peer)?.species,0,'Humans do not hunt their own kind');
        }
      }
      assert.ok(st.species[0].weapons!==undefined,'Weapons are made from wood and stone');
      assert.ok(roasting>0&&st.species[0].cooking!==undefined,'Prey is roasted at the fire');
      assert.equal(st.species[1].weapons,undefined);
    }
  }
  // ---- 世界の時計と昼夜の表示（Issue #30） ----
  {
    const {worldHour,daylightAt,dayPhase}=await server.ssrLoadModule('/src/environment.ts');
    const at=(h,m=0)=>{const d=new Date(2026,11,2,h,m);return d;};
    // 1日24時間の世界では現実の時刻と同じ。
    assert.equal(worldHour(at(23),at(9).getTime(),24),23);assert.equal(dayPhase(worldHour(at(12),at(9).getTime(),24)),'day');
    // 1日1時間の世界では、現実の正午でも世界は夜になりうる（生まれてから24倍で進む）。
    const noon=at(12), born=noon.getTime()-11/23*3600000;
    assert.ok(Math.abs(worldHour(noon,born,1)-23)<1e-6);assert.equal(dayPhase(worldHour(noon,born,1)),'night');
    assert.ok(daylightAt(23)<.1&&daylightAt(12)===1);
    assert.deepEqual([4.9,5,9.9,10,15.9,16,18.9,19,0].map(dayPhase),['night','morning','morning','day','day','evening','evening','night','night']);
    for(let h=0;h<24;h+=.5){const w=worldHour(at(Math.floor(h),(h%1)*60),at(0).getTime()-5e7,1);assert.ok(w>=0&&w<24);}
  }
  // ---- 観察カメラ（camera-rig.ts の計算） ----
  {
    const T=await import('three');
    const {homeView,eyeOf,pickGround,keepClear,rotateGain,distanceMax,DISTANCE_MIN,PITCH_MIN,PITCH_MAX}=await server.ssrLoadModule('/src/camera-rig.ts');
    const land=terrain(4242,preset(0,4242));
    // 初期視点は島全体が入る距離で、縦長の画面ではさらに引く。
    const wide=homeView(land.half,16/9), tall=homeView(land.half,9/16);
    assert.ok(tall.distance>wide.distance&&wide.distance<distanceMax(land.half)&&wide.distance>DISTANCE_MIN);
    // 視点は注視点から distance 離れ、pitch の角度で見下ろす。
    const eye=eyeOf({target:new T.Vector3(1,0,2),distance:5,azimuth:.3,pitch:.6});
    assert.ok(Math.abs(eye.distanceTo(new T.Vector3(1,0,2))-5)<1e-9&&Math.abs(eye.y-5*Math.sin(.6))<1e-9);
    // 画面中央の視線は地形と交わり、その点は地面の上にある。地平線より上を向いた視線は交わらない。
    const hit=pickGround(land,new T.Ray(eyeOf(wide),new T.Vector3().subVectors(wide.target,eyeOf(wide)).normalize()));
    assert.ok(hit&&Math.abs(hit.y-Math.max(land.height(hit.x,hit.z),-.02))<.02,'Center ray meets the ground');
    assert.equal(pickGround(land,new T.Ray(new T.Vector3(0,5,0),new T.Vector3(0,1,0))),undefined);
    // 地面・水面・岩の中には入らず、木の幹からは押し出される。
    for(let i=0;i<300;i++){
      const p=new T.Vector3(Math.cos(i)*land.half*.9*((i%7)/7),-3,Math.sin(i)*land.half*.9*((i%7)/7));
      keepClear(land,p);assert.ok(p.y>=Math.max(land.height(p.x,p.z),0)+.159,'Eye stays above ground and water');
    }
    const rock=land.obstacles.find(o=>o.type==='rock');
    if(rock){const p=keepClear(land,new T.Vector3(rock.x,land.height(rock.x,rock.z),rock.z));assert.ok(p.y>=land.height(rock.x,rock.z)+rock.height*.8);}
    const tree={x:0,z:0,radius:.45,height:4,type:'tree'}, flat={half:10,height:()=>0,obstacles:[tree]};
    const near=keepClear(flat,new T.Vector3(.1,1,0));assert.ok(Math.hypot(near.x,near.z)>=.319,'Eye is pushed out of tree trunks');
    // 近いほど回転は細かくなる。角度の範囲は俯瞰から地上近くまで。
    assert.ok(rotateGain(1,land.half)<rotateGain(distanceMax(land.half),land.half));
    assert.ok(PITCH_MIN<.06&&PITCH_MAX>1.4);
  }
  console.log('Camera passed: home view, eye placement, ground picking, no clipping into ground, rocks or trunks, zoom-aware rotation.');
  console.log('World clock passed: world hour follows the day length, phases morning/day/evening/night.');
  // ---- 段階11：生き物図鑑100種類と人間への進化 ----
  {
    const {bestiary,foundingForms,evolveForm,applyForm,canUse,legacyForm,stageNames}=await server.ssrLoadModule('/src/bestiary.ts');
    const {speciesKey,describe,formOf}=await server.ssrLoadModule('/src/species.ts');
    assert.equal(bestiary.length,104,'Original creature type IDs, three livestock forms and the samurai');
    assert.equal(new Set(bestiary.map(a=>a.name)).size,bestiary.length,'Names are unique');
    bestiary.forEach((a,i)=>{
      assert.equal(a.id,i);assert.ok([0,2,4,6,8].includes(a.legs)&&['plant','mixed','meat'].includes(a.diet)&&a.scale>0&&a.demand>0);
      if(a.mode==='fish')assert.ok(a.fins&&a.legs===0);
      if(a.arms)assert.equal(a.legs,2);
    });
    // 人間への系統：6段階がそろい、文明人まで続く。
    for(let k=1;k<=6;k++)assert.ok(bestiary.some(a=>a.primate===k),stageNames[k]);
    // 世界の始まりは環境に合う7つの型で、肉食も草食・雑食も入る。
    for(let b=0;b<12;b++){
      const forms=foundingForms(b,random(900+b),7);
      assert.equal(new Set(forms.map(f=>f.id)).size,forms.length);assert.ok(forms.length>=5,`${b}: ${forms.length}`);
      assert.ok(forms.some(f=>f.diet!=='meat'),'Founders include grazers');
      assert.ok(forms.every(f=>!f.primate||f.primate===1),'No humans at the start');
    }
    // 型の変化：同じなかまへ移りやすく、賢い霊長類は人間に近い段階へ進みやすい。
    let ups=0, steps=0;
    for(let i=0;i<400;i++){const from=bestiary.find(a=>a.primate===3);const to=evolveForm(from,.9,random(1200+i));steps++;if((to.primate??0)>3)ups++;assert.ok(to.primate,'Primates stay primates');}
    assert.ok(ups/steps>.5,`climb ${ups}/${steps}`);
    let walk=bestiary.find(a=>a.name==='リスザル'), reached=0;
    for(let i=0;i<300&&reached<6;i++){walk=evolveForm(walk,.95,random(1500+i));reached=Math.max(reached,walk.primate??0);}
    assert.equal(reached,6,'The lineage can reach civilization');
    const lion=bestiary.find(a=>a.name==='ライオン');
    for(let i=0;i<200;i++){const to=evolveForm(lion,.5,random(1800+i));assert.notEqual(to.id,lion.id);assert.ok(!to.primate||to.primate===1);}
    // 体のつくりは型が決め、子は型を受け継ぐ。型が変わると種族の体の基本形も変わる。
    const genes=applyForm({...mother.genes},bestiary.find(a=>a.name==='クモ'),1);
    assert.ok(genes.legs===8&&!genes.arms&&genes.diet==='meat'&&formOf(speciesKey(genes))===genes.form);
    assert.ok(describe(speciesKey(genes)).startsWith('クモのなかま'));
    let changed=0;
    for(let i=0;i<2000;i++){
      const child=inherit(genes,{...genes},random(2100+i),mutationChance(100)).genes;
      const form=bestiary[child.form];
      assert.ok(child.legs===form.legs&&child.fins===form.fins&&child.arms===form.arms,'Body follows the type');
      if(child.form!==genes.form){changed++;assert.notEqual(speciesKey(child),speciesKey(genes));}
    }
    assert.ok(changed>0&&changed<400,`type changes ${changed}`);
    // 文明の段階で使える力：サルは道具を使えず、人類は農耕まで、文明人は交易もできる。型のない個体は制限なし。
    const by=n=>({form:bestiary.find(a=>a.name===n).id});
    assert.ok(!canUse(by('リスザル'),'tools')&&canUse(by('チンパンジー'),'tools')&&!canUse(by('チンパンジー'),'weapons'));
    assert.ok(canUse(by('原人'),'weapons')&&!canUse(by('原人'),'fire')&&canUse(by('初期人類'),'fire'));
    assert.ok(canUse(by('人類'),'farming')&&!canUse(by('人類'),'trade')&&canUse(by('文明人'),'trade')&&canUse({},'trade'));
    assert.ok(!canUse(by('ライオン'),'tools'));
    // 古い保存データ：型のない個体は、これまでの見た目と身につけた力に合う型になり、種族の体の基本形も書き直される。
    assert.equal(legacyForm({diet:'plant',legs:2,fins:false},4).name,'初期人類');
    assert.equal(legacyForm({diet:'meat',legs:4,fins:false}).name,'ライオン');
    {
      const seed=11100, settings={...preset(0,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
      const old=JSON.parse(JSON.stringify(sim.state));
      for(const c of old.creatures){delete c.genes.form;c.genes.legs=4;c.genes.fins=false;c.genes.arms=false;c.genes.wings=0;}
      for(const sp of old.species)sp.key=sp.key.replace(/-f\d+/,'');
      const again=ecosystem(seed,terrain(seed,settings),settings,old);
      assert.ok(again.state.creatures.every(c=>c.genes.form!==undefined));
      for(const sp of again.state.species)if(again.state.creatures.some(c=>c.species===sp.id))assert.ok(/-f\d+/.test(sp.key));
      for(let i=0;i<800;i++)again.step(.075,.6);
    }
    // 生きた世界：たくさんの型が暮らし、外から新しい生き物がやってきて、種族の数が保たれる。
    {
      // 外から来る生き物や型の数は世界の成り行きで変わるため、いくつかの世界を順に試す。
      let seen=new Set(), arrivals=0, alive=0;
      for(const seed of [11202,11201,11203]){
        const settings={...preset(10,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
        seen=new Set();
        for(let i=0;i<48000*1.5;i++){
          sim.step(.075,Math.cos(i/4000)*.5+.5);
          if(i%200===0)for(const c of sim.state.creatures)seen.add(c.genes.form);
        }
        arrivals=sim.state.speciesArchive.filter(s=>s.ancestor===null&&s.born>0).length;
        alive=sim.state.species.filter(s=>s.extinct===undefined).length;
        if(seen.size>=8&&arrivals>0&&alive>=4)break;
      }
      assert.ok(seen.size>=8,`forms seen ${seen.size}`);assert.ok(arrivals>0,'New creatures arrive');assert.ok(alive>=4,`alive species ${alive}`);
    }
  }
  // 魚のように脚のない水の生き物は、陸に上がらない。以前の版で陸にいた個体は、読み込むと水の中へ戻る。
  {
    const {waterOnly}=await server.ssrLoadModule('/src/animal-shape.ts');
    for(const [b,seed] of [[1,11300],[7,11301],[0,11302]]){
      const settings={...preset(b,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
      let swimmers=0;
      for(let i=0;i<48000*.6;i++){
        sim.step(.075,Math.cos(i/4000)*.5+.5);
        if(i%50===0)for(const c of sim.state.creatures)if(waterOnly(c.genes)){swimmers++;assert.ok(land.swimmable(c.x,c.z),`${b}: fish on land at ${c.x.toFixed(1)},${c.z.toFixed(1)}`);}
        for(const e of sim.state.eggs??[])if(waterOnly(e.genes))assert.ok(land.swimmable(e.x,e.z),'Fish eggs stay in water');
      }
      if(b!==0)assert.ok(swimmers>0,`${b}: no water creatures`);
      const old=JSON.parse(JSON.stringify(sim.state));
      const fish=old.creatures.find(c=>waterOnly(c.genes));
      if(fish){
        const dry=land.features.find(f=>land.walkable(f.x,f.z));fish.x=dry.x;fish.z=dry.z;
        const again=ecosystem(seed,terrain(seed,settings),settings,old);
        const moved=again.state.creatures.find(c=>c.id===fish.id);
        assert.ok(land.swimmable(moved.x,moved.z),'Stranded fish return to the water');
      }
    }
  }
  // 木登りは猿のなかまだけ。広葉樹に木の実がなり、サルが登って食べる。
  {
    const {canClimb}=await server.ssrLoadModule('/src/ecosystem.ts');
    const {fruitTree}=await server.ssrLoadModule('/src/nature.ts');
    const {bestiary,applyForm}=await server.ssrLoadModule('/src/bestiary.ts');
    for(const a of bestiary){const g=applyForm({...mother.genes},a,1);assert.equal(canClimb(g),(a.primate??0)>=1&&g.arms&&!g.fins,a.name);}
    assert.ok(!fruitTree({tint:.9},1)&&!fruitTree({tint:.9},3)&&!fruitTree({tint:.3},5)&&fruitTree({tint:.8},5));
    const seed=11400, settings={...preset(5,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const monkey=bestiary.find(a=>a.name==='リスザル');
    const {speciesKey}=await server.ssrLoadModule('/src/species.ts');
    st.creatures.slice(0,6).forEach(c=>{applyForm(c.genes,monkey,1);c.species=0;c.hunger=.5;});
    st.species[0].key=speciesKey(st.creatures[0].genes);
    for(const t of st.trees)if(fruitTree(t,settings.biome)&&t.growth>.8)t.fruit=4;
    const fruitAt=()=>st.trees.reduce((s,t)=>s+(t.fruit??0),0);
    let picked=0, perchedOthers=0;
    for(let i=0;i<12000;i++){
      sim.step(.075,.6);
      for(const c of st.creatures){
        if(c.perch!==undefined&&!canClimb(c.genes))perchedOthers++;
        if(c.perch!==undefined&&c.action==='eat')picked++;
      }
      for(const t of st.trees){assert.ok((t.fruit??0)>=0&&(t.fruit??0)<=4);if(t.fruit)assert.ok(fruitTree(t,settings.biome));}
    }
    assert.equal(perchedOthers,0,'Only monkeys climb');
    assert.ok(picked>0,'Monkeys climb trees and eat fruit');
  }
  // ---- 段階12：群れのリーダーと指示（狩り・家作り・釣り・柵・大きな家） ----
  {
    const {FENCE_RADIUS,orderNames}=await server.ssrLoadModule('/src/ecosystem.ts');
    const {canUse,bestiary}=await server.ssrLoadModule('/src/bestiary.ts');
    const {speciesKey,speciesName,personName}=await server.ssrLoadModule('/src/species.ts');
    const by=n=>({form:bestiary.find(a=>a.name===n).id});
    assert.ok(!canUse(by('チンパンジー'),'fishing')&&canUse(by('原人'),'fishing')&&!canUse(by('原人'),'fence')&&canUse(by('初期人類'),'fence')&&!canUse(by('初期人類'),'house')&&canUse(by('人類'),'house'));
    assert.ok(personName(5,1)!==personName(6,1)&&personName(5,1)===personName(5,1));
    // 指示の種類は世界の成り行きで変わるため、いくつかの世界を順に試し、そろうまで続ける（どの世界でも不変条件は確かめる）。
    const orders=new Set();let entered=0, leaders=0;
    for(const trial of [12109,12110,12112]){
      const seed=trial, settings={...preset(6,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
      const spots=[];for(let x=-12;x<=12;x++)for(let z=-12;z<=12;z++)if(land.walkable(x,z,.6))spots.push({x,z});
      const shore=spots.filter(p=>[0,1,2,3,4,5,6,7].some(k=>land.swimmable(p.x+Math.cos(k)*5,p.z+Math.sin(k)*5)));
      const A=(shore.length?shore:spots)[0];
      st.creatures.forEach((c,i)=>{
        const human=i<9;
        Object.assign(c.genes,{form:undefined},human?{legs:2,arms:true,intelligence:.85,social:.8,diet:'mixed',aggression:.6,fins:false,wings:0,strength:.7}:{diet:i===13?'meat':'plant',legs:4,arms:false,intelligence:.3,wings:0,fins:false});
        c.species=human?0:1+(i===13?1:0);c.hunger=.45;
        if(human){const p=spots.filter(q=>Math.hypot(q.x-A.x,q.z-A.z)<5&&Math.hypot(q.x-A.x,q.z-A.z)>1.2)[i*2]??A;c.x=p.x+.3;c.z=p.z+.3;}
      });
      st.species=[0,1,2].map(id=>({id,key:speciesKey(st.creatures.find(c=>c.species===id).genes),name:speciesName(id,seed),born:0,ancestor:null,peak:10,...(id===0?{tools:0,weapons:0}:{})}));
      st.nests=[];for(let j=0;j<3;j++)st.nests.push({id:j,species:0,x:A.x+Math.cos(j*2.1)*2.5,z:A.z+Math.sin(j*2.1)*2.5,strength:1,built:0,level:2});st.nextNest=3;
      st.settlements.splice(0,st.settlements.length,{id:0,species:0,x:A.x,z:A.z,founded:0,store:.2,motif:.1,custom:'dance'});
      const seen=new Set();
      const before=new Map();
      for(let i=0;i<48000;i++){
        sim.step(.075,.6);
        const t=st.settlements[0];
        for(const e of st.history.log)if(e.t>st.elapsed-.075&&!seen.has(e)){seen.add(e);if(e.type==='order')orders.add(e.order);if(e.type==='leader')leaders++;if(e.type==='house')orders.add('built-house');if(e.type==='fenced')orders.add('fenced');}
        for(const c of st.creatures){
          const d=Math.hypot(c.x-t.x,c.z-t.z), was=before.get(c.id);
          // A species that split directly from the residents is admitted as kin.
          const lineage=st.species.find(s=>s.id===c.species);
          const foreign=c.species!==t.species&&lineage?.ancestor!==t.species;
          if(t.abandoned===undefined&&(t.fence??0)>=1&&foreign&&!c.flying&&!c.genes.fins&&was!==undefined&&was>=FENCE_RADIUS&&d<FENCE_RADIUS-.3)entered++;
          before.set(c.id,d);
        }
        // リーダーはその集落の種族の個体（亡くなった直後の1歩だけは、次の見直しまで残る）。
        if(t.leader!==undefined&&t.abandoned===undefined)assert.ok(st.creatures.some(c=>c.id===t.leader&&c.species===t.species)||st.history.log.some(e=>e.type==='death'&&e.id===t.leader),'The leader is a living member');
        if(t.order)assert.ok(orderNames[t.order.kind]&&t.order.until>st.elapsed-1);
      }
      if(['hunt','fence','build','house','built-house','fenced'].every(k=>orders.has(k))&&leaders>=1)break;
    }
    const seed=12109, settings={...preset(6,seed),disasters:0};
    assert.ok(leaders>=1,'A leader emerges');
    for(const kind of ['hunt','fence','build','house','built-house','fenced'])assert.ok(orders.has(kind),`order ${kind} (${[...orders]})`);
    // Isolate the fishing fallback from hunts and housing in the long simulation above.
    const coast={...terrain(seed,settings),features:[],height:()=>1,
      walkable:(x,z)=>x<4&&Math.hypot(x,z)<14,swimmable:(x,z)=>x>=4&&Math.hypot(x,z)<15};
    const fishery=ecosystem(seed,coast,settings);
    const fishing=fishery.state;
    fishing.creatures=fishing.creatures.slice(0,4);
    const fishers=fishing.creatures[0].species;
    fishing.species.find(s=>s.id===fishers).tools=0;
    for(const [i,c] of fishing.creatures.entries()){
      Object.assign(c,{x:i*.6,z:i-1.5,species:fishers,hunger:.34,thirst:0,fatigue:0,rethink:0,cooldown:100});
      Object.assign(c.genes,{form:undefined,arms:true,legs:2,fins:false,wings:0,diet:'mixed',intelligence:.85});
    }
    fishing.food=[];
    fishing.nests=[-2,2].map((z,id)=>({id,species:fishers,x:0,z,strength:1,built:0,level:2}));
    fishing.nextNest=2;
    const village={id:0,species:fishers,x:0,z:0,founded:0,store:0,motif:.1,custom:'dance'};
    fishing.settlements.push(village);
    for(let i=0;i<900&&village.store<.04;i++)fishery.step(.075,.6);
    assert.equal(village.order?.kind,'fish','A leader with hungry residents and no quarry orders fishing');
    assert.ok(village.store>=.04,'Fishing delivers food to the settlement');
    assert.equal(entered,0,'Other animals do not get through the fence');
  }
  // ---- 段階12.1：柵の内側に動物を入れない／文明人が狩りをして肉を焼いて食べる ----
  {
    const {FENCE_RADIUS}=await server.ssrLoadModule('/src/ecosystem.ts');
    const {bestiary}=await server.ssrLoadModule('/src/bestiary.ts');
    const {speciesKey,speciesName}=await server.ssrLoadModule('/src/species.ts');
    const form=n=>bestiary.find(a=>a.name===n).id;
    // 狩りの成り行きは世界ごとに違うため、いくつかの世界を順に試し、狩りと調理が見られるまで続ける（柵の不変条件は毎回確かめる）。
    let kills=0, cooks=0;
    for(const seed of [12202,12203,12204,12205,12206]){
    const settings={...currentPreset(6,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const spots=[];for(let x=-30;x<=30;x++)for(let z=-30;z<=30;z++)if(land.walkable(x,z,.6))spots.push({x,z});
    const A=spots.reduce((m,p)=>Math.hypot(p.x,p.z)<Math.hypot(m.x,m.z)?p:m);
    const civ=form('文明人'), bird=bestiary.find(a=>a.mode==='bird'&&a.diet!=='meat')?.id;
    const near=spots.filter(q=>{const d=Math.hypot(q.x-A.x,q.z-A.z);return d>1.2&&d<5;});
    const out=spots.filter(q=>{const d=Math.hypot(q.x-A.x,q.z-A.z);return d>FENCE_RADIUS+2&&d<FENCE_RADIUS+9;});
    st.creatures.forEach((c,i)=>{
      const kind=i<8?0:i<11?2:1;
      if(kind===0)Object.assign(c.genes,{form:civ,legs:2,arms:true,intelligence:.9,social:.8,diet:'mixed',aggression:.6,fins:false,wings:0,strength:.75});
      else if(kind===2)Object.assign(c.genes,{form:bird,legs:2,arms:false,intelligence:.3,diet:'plant',fins:false,wings:1});
      else Object.assign(c.genes,{form:undefined,diet:'plant',legs:4,arms:false,intelligence:.3,wings:0,fins:false});
      c.species=kind;c.hunger=kind===0?.55:.3;c.flying=false;c.perch=undefined;
      const p=(kind===0?near:out)[(i*7)%(kind===0?near:out).length];c.x=p.x+.3;c.z=p.z+.3;c.target={x:c.x,z:c.z};c.path=undefined;
    });
    st.species=[0,1,2].map(id=>({id,key:speciesKey(st.creatures.find(c=>c.species===id).genes),name:speciesName(id,seed),born:0,ancestor:null,peak:10,...(id===0?{tools:0,weapons:0,cooking:0}:{})}));
    st.nests=[];for(let j=0;j<3;j++)st.nests.push({id:j,species:0,x:A.x+Math.cos(j*2.1)*2.5,z:A.z+Math.sin(j*2.1)*2.5,strength:1,built:0,level:3});st.nextNest=3;
    st.settlements.splice(0,st.settlements.length,{id:0,species:0,x:A.x,z:A.z,founded:0,store:.3,motif:.1,custom:'dance',fence:1});
    const hadMeat=new Set();let inside=0, fencedSeconds=0;
    const root=id=>{let sp=st.species.find(s=>s.id===id);while(sp&&sp.ancestor!==null&&sp.ancestor!==undefined)sp=st.species.find(s=>s.id===sp.ancestor);return sp?.id;};
    for(let i=0;i<16000;i++){
      sim.step(.075,.6);
      const t=st.settlements[0];
      if(t.abandoned!==undefined)break;
      fencedSeconds=st.elapsed;
      for(const c of st.creatures){
        if(root(c.species)===0){if(c.meat&&!hadMeat.has(c.id))kills++;if(c.meat)hadMeat.add(c.id);else hadMeat.delete(c.id);if(c.action==='cook')cooks++;}
        // 柵の外の種族は、地上にいる限り柵の内側にいない（飛んでいる最中は上を越えてよい）。
        else if(c.pen!==t.id&&!c.flying&&!c.genes.fins&&Math.hypot(c.x-t.x,c.z-t.z)<FENCE_RADIUS-.3)inside++;
      }
    }
    assert.ok(fencedSeconds>=300,'Observe an occupied fenced settlement for at least five simulated minutes');
    assert.equal(inside,0,'Animals of other species stay outside a finished fence (births, landings and tree descents included)');
    if(kills>0&&cooks>0)break;
    }
    assert.ok(kills>0,'Civilized people hunt and bring meat home');
    assert.ok(cooks>0,'They roast the meat by the fire');
  }
  console.log('Stage 12.1 passed: fences keep other animals out, civilized people hunt and roast their catch.');
  // ---- 段階13：文明人の畑と、侍の城 ----
  {
    const {CASTLE_RADIUS}=await server.ssrLoadModule('/src/ecosystem.ts');
    const {bestiary,evolveForm}=await server.ssrLoadModule('/src/bestiary.ts');
    const {speciesKey,speciesName}=await server.ssrLoadModule('/src/species.ts');
    const form=n=>bestiary.find(a=>a.name===n).id;
    const seed=13304, settings={...currentPreset(6,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const spots=[];for(let x=-12;x<=12;x++)for(let z=-12;z<=12;z++)if(land.walkable(x,z,.6))spots.push({x,z});
    const A=spots.reduce((m,p)=>Math.hypot(p.x,p.z)<Math.hypot(m.x,m.z)?p:m);
    const near=spots.filter(q=>{const d=Math.hypot(q.x-A.x,q.z-A.z);return d>1.2&&d<5;});
    const out=spots.filter(q=>{const d=Math.hypot(q.x-A.x,q.z-A.z);return d>10;});
    st.creatures.forEach((c,i)=>{
      const human=i<9;
      if(human)Object.assign(c.genes,{form:form('侍'),legs:2,arms:true,intelligence:.92,social:.9,diet:'mixed',aggression:.4,fins:false,wings:0,strength:.8});
      else Object.assign(c.genes,{form:undefined,diet:'plant',legs:4,arms:false,intelligence:.3,wings:0,fins:false});
      c.species=human?0:1;c.hunger=.35;c.flying=false;c.perch=undefined;
      const list=human?near:out, p=list[(i*7)%list.length];c.x=p.x+.3;c.z=p.z+.3;c.target={x:c.x,z:c.z};c.path=undefined;
    });
    st.species=[0,1].map(id=>({id,key:speciesKey(st.creatures.find(c=>c.species===id).genes),name:speciesName(id,seed),born:0,ancestor:null,peak:10,...(id===0?{tools:0,weapons:0,cooking:0}:{})}));
    st.nests=[];for(let j=0;j<4;j++)st.nests.push({id:j,species:0,x:A.x+Math.cos(j*1.57)*6,z:A.z+Math.sin(j*1.57)*6,strength:1,built:0,level:j<2?3:2});st.nextNest=4;
    st.settlements.splice(0,st.settlements.length,{id:0,species:0,x:A.x,z:A.z,founded:0,store:.4,motif:.1,custom:'dance',fence:1});
    let tilled=-1, harvests=0, castleAt=-1, inside=0;
    for(let i=0;i<20000;i++){
      const t=st.settlements[0];
      sim.step(.075,.6);
      if(t.field&&t.field.till>=1&&tilled<0)tilled=i;
      harvests=t.field?.harvests??0;
      if(t.castle&&t.castle.progress>=1&&castleAt<0)castleAt=i;
      if(t.castle&&t.castle.progress>=.3)for(const c of st.creatures)if(!c.flying&&c.perch===undefined&&Math.hypot(c.x-t.castle.x,c.z-t.castle.z)<CASTLE_RADIUS-.05)inside++;
      assert.equal(t.abandoned,undefined,'town stays');
    }
    const t=st.settlements[0];
    // 文明人から侍への進化
    const rng=random(5);let seen=0;for(let i=0;i<200;i++)if(evolveForm(bestiary[form('文明人')],.95,rng).name==='侍')seen++;
    
    assert.ok(tilled>=0,'Civilized people till a field');
    assert.ok(harvests>=1,`They plant, grow and harvest vegetables (${harvests})`);
    assert.ok(castleAt>=0,'Samurai with two big houses build a castle');
    assert.equal(inside,0,'Nobody stands inside the castle walls');
    assert.ok(seen>0&&seen<120,`Civilized people sometimes become samurai (${seen}/200)`);
    // 家族と資材（段階13）：同じ家に住む家族ができ、木・石・藁が集落に集まり、新しく建った家どうしは重ならない。
    const families=new Map();for(const c of st.creatures)if(c.home!==undefined)families.set(c.home,(families.get(c.home)??0)+1);
    assert.ok([...families.values()].some(n=>n>=2),'Families share a house');
    assert.ok(['wood','stone','straw'].some(k=>(t.stock?.[k]??0)>0)||(t.castle?.paid??0)>=3,'Materials are gathered');
    const {HOUSE_GAP}=await server.ssrLoadModule('/src/ecosystem.ts');
    const homes=st.nests.filter(n=>(n.level??1)>=2&&n.id>=4);
    for(const a of homes)for(const b of st.nests.filter(n=>(n.level??1)>=2&&n!==a))assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=HOUSE_GAP-.01,'New houses keep their distance');
  }
  // ---- PROJECT LIVING WORLD Phase 1：自然な移動 ----
  {
    const {turnToward,nextSpeed,acceleration,turnRate,angleDelta}=await server.ssrLoadModule('/src/steering.ts');
    // 向きは1ステップで旋回の上限までしか変わらず、反対側への回り込みも最短の向きで回る。
    assert.ok(Math.abs(turnToward(0,Math.PI*.9,2,.1)-.2)<1e-9,'Turning is limited by the turn rate');
    assert.ok(Math.abs(angleDelta(Math.PI*.9,-Math.PI*.9)-Math.PI*.2)<1e-9,'Turns take the short way around');
    assert.ok(turnRate(.3,false,false)>turnRate(.8,false,false)&&turnRate(.5,true,false)>turnRate(.5,false,false),'Small or urgent bodies turn faster');
    // 速さは加速度の上限つきで上がり、急な方向転換と目的地の手前で落ちる。
    const acc=acceleration(.4,false);
    assert.ok(Math.abs(nextSpeed(0,2,0,10,.1,acc)-acc.up*.1)<1e-9,'Speed ramps up gradually');
    assert.ok(nextSpeed(2,2,Math.PI/2,10,.1,acc)<2,'Sharp turns slow the walker');
    assert.ok(nextSpeed(2,2,0,.4,.1,acc)<2,'It slows before arriving');
    // シミュレーションの個体も、止まった状態から少しずつ加速する。
    const seed=1401, settings=preset(6,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    let ramps=0;
    for(let i=0;i<400;i++){
      const before=new Map(sim.state.creatures.map(c=>[c.id,c.velocity??0]));
      sim.step(.075,.6);
      for(const c of sim.state.creatures)if((before.get(c.id)??0)===0&&(c.velocity??0)>0){ramps++;assert.ok(c.velocity<g_speed(c)*3,'No instant top speed');}
    }
    function g_speed(c){return c.genes.speed;}
    assert.ok(ramps>0,'Creatures start moving from rest');
  }
  console.log('Living World Phase 1 passed: turning and speed change gradually.');
  // ---- PROJECT LIVING WORLD Phase 2：生命の脳・欲求・性格 ----
  {
    const {temperament,learnTemper,weigh,reasonFor,leisureScore}=await server.ssrLoadModule('/src/mind.ts');
    const genes={aggression:.2,curiosity:.8,social:.6,strength:.5,intelligence:.6};
    const t=temperament(genes,undefined);
    for(const v of Object.values(t))assert.ok(v>=0&&v<=1,'Temperament stays within 0..1');
    const shy=temperament(genes,{bold:-.3});
    assert.ok(shy.boldness<t.boldness&&shy.caution>t.caution,'Experience can make an animal more cautious');
    const c={};for(let i=0;i<100;i++)learnTemper(c,{bold:-.05});
    assert.equal(c.temper.bold,-.3,'Learned personality shifts are bounded');
    // 怖いときは食べるより逃げる。安心しているときは食べる。
    const base={hunger:.7,thirst:.2,fatigue:.2,cold:0,heat:0,health:1,safety:.2,curiosity:.3,social:.3,mating:0,parenting:0,territory:0,stress:.5,play:0};
    const scared=[{action:'eat',score:1},{action:'flee',score:.8}];weigh(scared,{...base,fear:.9},t,'eat',0);
    assert.ok(scared[1].score>scared[0].score,'Fear outweighs hunger');
    const calm=[{action:'eat',score:1},{action:'flee',score:.8}];weigh(calm,{...base,fear:0,safety:.9},t,'eat',0);
    assert.ok(calm[0].score>calm[1].score,'A safe, hungry animal eats');
    assert.ok(leisureScore({...base,fear:0,safety:.9,hunger:.1,thirst:.1},.6)>leisureScore({...base,fear:.6,safety:.2,hunger:.1,thirst:.1},.6),'Leisure needs safety');
    assert.ok(reasonFor('eat',{...base,fear:0}).includes('空腹'),'Reasons come from the drives that were used');
    // シミュレーション：休む個体がいて、行動の理由はいつも書かれている。
    const seed=1402, settings=preset(6,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    let rested=false;
    for(let i=0;i<6000;i++){
      sim.step(.075,.6);
      for(const cr of sim.state.creatures){
        if(cr.action==='rest')rested=true;
        if(cr.why!==undefined)assert.ok(cr.why.length>0,`A reason is shown for ${cr.action}`);
      }
    }
    assert.ok(rested,'Animals spend some time doing nothing in particular');
  }
  console.log('Living World Phase 2 passed: drives compete, personality shifts with experience, idle time and reasons.');
  // ---- PROJECT LIVING WORLD Phase 3：感覚・記憶・学習 ----
  {
    const {senseProfile,sees,hears,smells,lineBlocked}=await server.ssrLoadModule('/src/senses.ts');
    const {bestiary}=await server.ssrLoadModule('/src/bestiary.ts');
    const seed=1403, settings=preset(6,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    const deer={...sim.state.creatures[0].genes,form:bestiary.find(a=>a.name==='シカ')?.id??0,eyeSize:.5,ears:.5,eyes:2};
    const eye=senseProfile(deer,false), owl=senseProfile({...deer},true);
    const open={daylight:1,fog:0,windAngle:0,wind:0,obstacles:[]};
    const me={x:0,z:0,angle:0};
    assert.ok(sees(me,eye,{x:0,z:5},1,open),'An animal sees what is in front of it');
    assert.ok(!sees(me,eye,{x:0,z:eye.sight*3},1,open),'It cannot see beyond its sight');
    if(eye.fov<Math.PI*2)assert.ok(!sees(me,eye,{x:0,z:-6},1,open)||eye.fov>Math.PI*1.9,'Things behind it are outside its field of view');
    assert.ok(sees(me,eye,{x:0,z:-1},1,open),'It notices something touching distance away even behind it');
    const rock={x:0,z:3,radius:.8};
    assert.ok(lineBlocked(me,{x:0,z:6},[rock])&&!sees(me,eye,{x:0,z:6},1,{...open,obstacles:[rock]}),'Rocks and trees block the view');
    assert.ok(!sees(me,eye,{x:0,z:eye.sight*.8},1,{...open,daylight:0}),'Darkness shortens sight');
    assert.ok(owl.night>eye.night,'Nocturnal animals see better at night');
    assert.ok(hears(me,eye,{x:0,z:-8},1,3)&&!hears(me,eye,{x:0,z:-8},1,0),'Moving animals are heard, still ones are not');
    // 匂い：風が相手から自分へ吹いていれば遠くまで届き、反対向きなら届かない。
    const far={x:0,z:-eye.smell*1.4};
    assert.ok(smells(me,eye,far,{...open,wind:1,windAngle:0})&&!smells(me,eye,far,{...open,wind:1,windAngle:Math.PI}),'Scent travels downwind');
    // シミュレーション：水を飲んだ場所を覚え、食べているのを見た仲間はその場所を覚える。
    let drank=false, learned=false;
    for(let i=0;i<8000&&!(drank&&learned);i++){
      sim.step(.075,.6);
      for(const c of sim.state.creatures){if(c.memory.water)drank=true;if((c.memory.foodSites??[]).some(site=>site.value>0&&site.value<.3))learned=true;}
    }
    assert.ok(drank,'Animals remember where they drank');
    assert.ok(learned,'Animals learn food places by watching others eat');
  }
  console.log('Living World Phase 3 passed: sight, field of view, occlusion, night, hearing, scent and wind, remembered water, learning by watching.');
  // ---- PROJECT LIVING WORLD Phase 4：捕食・縄張り・群れ・関係 ----
  {
    const {touchBond,fadeBonds,closest,avoids,MAX_BONDS}=await server.ssrLoadModule('/src/bonds.ts');
    const owner={};
    for(let i=0;i<20;i++)touchBond(owner,i,{affinity:i*.01},0);
    assert.ok(owner.bonds.length<=MAX_BONDS,'Only the strongest relationships are kept');
    touchBond(owner,99,{affinity:.8,trust:.5},0);
    assert.equal(closest(owner.bonds,()=>true).id,99,'The closest friend is the one with the most affinity');
    touchBond(owner,50,{hostility:.6},0);assert.ok(avoids(owner.bonds.find(b=>b.id===50)),'Hostile animals are avoided');
    const before=owner.bonds.find(b=>b.id===99).affinity;fadeBonds(owner,1800);
    assert.ok(Math.abs(owner.bonds.find(b=>b.id===99).affinity-before/2)<1e-9,'Relationships fade by half in about half an hour');
    // 追いつけない獲物は、やがて諦める。
    const seed=1404, settings={...preset(6,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const spots=[];for(let x=-10;x<=10;x++)for(let z=-10;z<=10;z++)if(land.walkable(x,z,.7))spots.push({x,z});
    const [hunter,prey]=st.creatures;
    st.creatures=[hunter,prey];
    Object.assign(hunter.genes,{diet:'meat',speed:.4,strength:.2,aggression:.9,form:undefined,legs:4,wings:0,fins:false});
    Object.assign(prey.genes,{diet:'plant',speed:2.4,form:undefined,legs:4,wings:0,fins:false});
    hunter.species=0;prey.species=1;st.species=[{...st.species[0],id:0},{...st.species[0],id:1,key:'prey'}];
    const a=spots[0], b=spots.find(p=>Math.hypot(p.x-a.x,p.z-a.z)>3&&Math.hypot(p.x-a.x,p.z-a.z)<5)??spots[1];
    Object.assign(hunter,{x:a.x,z:a.z,hunger:.9,thirst:0,fatigue:0,action:'hunt',peer:prey.id,target:{x:b.x,z:b.z},rethink:60,age:hunter.age});
    Object.assign(prey,{x:b.x,z:b.z,hunger:0,thirst:0,fatigue:0,rethink:0});
    let gaveUp=false, chased=false;
    // 見失う・疲れる・時間がかかりすぎる、のどれかで狩りをやめる。
    for(let i=0;i<1200&&!gaveUp;i++){sim.step(.075,.6);if(hunter.huntPhase==='chase')chased=true;if(chased&&((hunter.huntRest??0)>st.elapsed||hunter.action!=='hunt'))gaveUp=true;if(prey.health<=0)break;}
    assert.ok(chased,'The hunter chases');
    assert.ok(gaveUp||prey.health<=0,'A hunter that cannot catch up gives up');
  }
  console.log('Living World Phase 4 passed: relationships, hunting stages and giving up.');
  // ---- PROJECT LIVING WORLD Phase 5：一生・家系 ----
  {
    const {addRecord,recordDeath,ancestors,descendants,prune,MAX_RECORDS}=await server.ssrLoadModule('/src/lineage.ts');
    const book={};
    addRecord(book,{id:1,species:0,parents:[],generation:1,born:0},'born',0);
    addRecord(book,{id:2,species:0,parents:[],generation:1,born:0},'born',0);
    addRecord(book,{id:3,species:0,parents:[1,2],generation:2,born:10},'born',10);
    addRecord(book,{id:4,species:0,parents:[3],generation:3,born:20},'born',20);
    assert.deepEqual(ancestors(book,4,3).map(r=>r.id).sort(),[1,2,3],'Ancestors are traced');
    assert.deepEqual(descendants(book,1,3).map(r=>r.id).sort(),[3,4],'Descendants are traced');
    assert.ok(book[1].life.some(m=>m.kind==='child'),'Parents remember their children');
    recordDeath(book,1,30,'age');assert.equal(book[1].died,30,'Records remain after death');
    for(let i=10;i<MAX_RECORDS+200;i++){addRecord(book,{id:i,species:0,parents:[],generation:1,born:i},'born',i);recordDeath(book,i,i+1,'age');}
    prune(book,[4],[1]);
    assert.ok(Object.keys(book).length<=MAX_RECORDS,'The record book stays bounded');
    assert.ok(book[1]&&book[3]&&book[4],'Favorites, the living and their families are kept');
    // シミュレーション：生まれた個体・亡くなった個体が記録され、親子がたどれる。
    const seed=1405, settings=preset(6,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
    for(let i=0;i<16000;i++)sim.step(.075,Math.cos(i/4000)*.5+.5);
    const L=sim.state.lineage, recs=Object.values(L);
    assert.ok(sim.state.creatures.every(c=>L[c.id]),'Every living creature has a record');
    assert.ok(recs.some(r=>r.parents.length&&r.parents.some(p=>L[p])),'Children are linked to recorded parents');
    assert.ok(recs.some(r=>r.died!==undefined)||sim.state.history.deaths===0,'Deaths are recorded');
    const copy=JSON.parse(JSON.stringify(sim.state));assert.deepEqual(copy.lineage,L,'The record book survives saving');
  }
  console.log('Living World Phase 5 passed: lineage records, ancestors and descendants, bounded and saved.');
  // ---- PROJECT LIVING WORLD Phase 6・7：土の栄養・亡きがら・獣道 ----
  {
    const {makeTraces,tread,weather,enrich,growthFactor,trailAt,soilAt,fitTraces}=await server.ssrLoadModule('/src/traces.ts');
    const t=makeTraces(10), p={x:1,z:1};
    for(let i=0;i<4000;i++)tread(t,p,1,.075);
    assert.ok(trailAt(t,p)>.5,'Frequent footsteps wear a trail');
    assert.ok(growthFactor(t,p)<growthFactor(t,{x:-5,z:-5}),'Plants grow less on a trampled trail');
    const worn=trailAt(t,p);weather(t,1200);assert.ok(Math.abs(trailAt(t,p)-worn/2)<.02,'Unused trails fade by half in about twenty minutes');
    enrich(t,{x:-5,z:-5},.8);assert.ok(growthFactor(t,{x:-5,z:-5})>1.2,'Rich soil helps plants grow');
    const wider=fitTraces(t,14);assert.ok(Math.abs(soilAt(wider,{x:-5,z:-5})-soilAt(t,{x:-5,z:-5}))<1e-9,'Traces survive the island growing');
    // シミュレーション：亡きがらは分解されて土を肥やし、よく通る場所に獣道ができる。
    const seed=1406, settings=preset(6,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const body={x:st.creatures[0].x,z:st.creatures[0].z};
    st.carcasses=[{...body,amount:.6,t:0,species:-1}];
    const before=soilAt(st.traces,body);
    for(let i=0;i<4000;i++)sim.step(.075,.6);
    assert.ok(soilAt(st.traces,body)>before,'A decomposing body enriches the soil');
    assert.ok(st.traces.trail.some(v=>v>.1),'Animals leave trails');
    const copy=JSON.parse(JSON.stringify(st)), again=ecosystem(seed,land,settings,copy);assert.ok(again.state.traces.trail.some(v=>v>.1),'Trails are saved');
  }
  console.log('Living World Phase 6-7 passed: soil nutrients, decomposition, trails.');
  console.log('Stage 13 passed: fields are tilled, planted and harvested; samurai build a castle.');
  // ---- 段階13：近すぎる集落どうしは、境で争う ----
  {
    const {CLASH_DISTANCE,TOWN_GAP,tie}=await server.ssrLoadModule('/src/ecosystem.ts');
    assert.ok(TOWN_GAP<CLASH_DISTANCE,'Towns are founded apart, but may still end up close enough to clash');
    // 広い世界：初期値は72m。広い島ほど草木も多く、密度はほぼ同じ。
    const wide=currentPreset(6,7), small={...wide,size:34};
    assert.equal(wide.size,72);
    const density=(st)=>terrain(7,st).features.filter(f=>f.type!=='reed').length/(st.size/2)**2;
    assert.ok(Math.abs(density(wide)/density(small)-1)<.25,'Plant density stays similar on a wider island');
    const seed=13401, settings={...currentPreset(6,seed),disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings), st=sim.state;
    const [a,b]=[{x:-9,z:0},{x:9,z:0}];
    st.settlements.splice(0,st.settlements.length,{id:0,species:0,...a,founded:0,store:.4},{id:1,species:1,...b,founded:0,store:.4});
    st.nests=[0,1,2,3].map(i=>({id:i,species:i<2?0:1,x:(i<2?a.x:b.x)+(i%2?2.5:-2.5),z:2,strength:1,built:0,level:2}));st.nextNest=4;
    for(const c of st.creatures){c.species=c.id%2;const home=c.species?b:a;c.x=home.x+(c.id%5)*.4;c.z=home.z-1+(c.id%3)*.4;c.target={x:c.x,z:c.z};}
    let clash=false;
    for(let i=0;i<12000&&!clash;i++){sim.step(.075,.6);for(const n of st.nests)n.strength=1;clash=st.history.log.some(e=>e.type==='clash');}
    assert.ok(clash,'Towns that are too close start a border conflict');
    assert.ok(tie(st.settlements[0],st.settlements[1])<-.2,'Their relationship has soured');
  }
  console.log('Stage 12 passed: leaders, orders for hunting, building, fishing, fences and bigger houses, fences keep animals out.');
  console.log('Stage 11 passed: creature catalog, founders by habitat, type evolution, human lineage to civilization, stage skills, legacy saves, arrivals.');
  console.log('Stage 10 passed: land grows outward with plants and saplings, caves on hillsides, weapons, roasting prey by the fire.');
  console.log('Stage 9 passed: settlement stores, gifts and trade, raids, friendship, spreading customs, festivals.');
  console.log('Stage 8 passed: path finding around obstacles, flight, tree climbing, winged species.');
  console.log('Stage 7 passed: genetic speciation, eggs laid, incubated and hatched, chilled eggs, disease spread and recovery.');
  console.log('Stage 6 passed: trees grow, die and fall, obstacles follow standing trees, disasters, wildfire and flood effects.');
  console.log('Stage 5 passed: catch-up plan, duration labels, fast-forwarded worlds keep their rules.');
  console.log('Stage 4 passed: tool discovery, dwellings, settlements with sowing, abandonment; none without tool users.');
  console.log('Stage 3 passed: species by body plan, branching and extinction, nests, juveniles following parents.');
  console.log('Stage 2 passed: two-legged bodies with arms, fins in water-adapted lineages, swimming and algae.');
  console.log('Stage 1 passed: reproducible seasons and weather, climate-appropriate weather, plant growth, seeding and withering.');
  console.log(`Phase 3 passed: reproducible inheritance, mutation counts ${rare}/${usual}/${frequent}, breeding and generations in all presets, population limit, legacy save migration, one-time 1-hour day for version 2.`);
}finally{await server.close();}

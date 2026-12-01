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
}finally{await server.close();}

import assert from 'node:assert/strict';
import { createServer } from 'vite';

const vite=await createServer({server:{middlewareMode:true,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
try{
  const {ecosystem,populationLimit}=await vite.ssrLoadModule('/src/ecosystem.ts');
  const {makeField}=await vite.ssrLoadModule('/src/field.ts');
  const {makePlanet,planetSave,validPlanet}=await vite.ssrLoadModule('/src/planet.ts');
  const {makeRegions,REGION}=await vite.ssrLoadModule('/src/regions.ts');
  const {terrain,preset}=await vite.ssrLoadModule('/src/world.ts');
  const seed=13030, settings=preset(6,seed), land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
  for(let i=0;i<400;i++)sim.step(.075,.6);
  const flat=makeField(seed,settings,land,100), regions=makeRegions(seed,settings,flat);
  const limit=populationLimit(sim.state);
  regions.advance(sim,3600,limit,Infinity,undefined,30);
  assert.ok(regions.totals().creatures>30);

  const before=JSON.stringify({creatures:sim.state.creatures,species:sim.state.species,history:sim.state.history});
  const flatSave=JSON.stringify(regions.state);
  const meta=planetSave(land,100,regions.state);
  assert.ok(validPlanet(meta));
  const world=makePlanet(seed,settings,land,meta);
  const globe=makeRegions(seed,settings,world,JSON.parse(flatSave));
  assert.equal(globe.totals().creatures,regions.totals().creatures);
  assert.equal(JSON.stringify({creatures:sim.state.creatures,species:sim.state.species,history:sim.state.history}),before);
  assert.deepEqual(globe.state.cells,JSON.parse(flatSave).cells);

  for(const point of [{x:0,z:0},{x:world.offset,z:0},{x:200,z:-80},{x:world.offset-96,z:125}]){
    const n=world.direction(point.x,point.z), p=world.point(n);
    assert.ok(Math.abs(Math.hypot(n.x,n.y,n.z)-1)<1e-10);
    assert.ok(Math.hypot(p.x-point.x,p.z-point.z)<1e-8);
  }
  for(let i=0;i<300;i++){
    const a=i/300*Math.PI*2, x=Math.cos(a)*(world.hemisphere-.0001), z=Math.sin(a)*(world.hemisphere-.0001);
    assert.ok(Math.abs(world.height(x,z)-world.height(x+world.offset,z))<.001,'Same terrain on both sides of the equator');
  }
  for(let i=0;i<80;i++){
    const a=i*.628,r=i*3.5,x=Math.cos(a)*r,z=Math.sin(a)*r;
    assert.equal(world.height(x,z),flat.inIsland(x,z)?land.height(x,z):flat.height(x,z));
  }
  const tile=world.neighbor(world.hemisphere/REGION-1,0,1,0);
  const [rx,rz]=tile.split(',').map(Number);
  assert.ok(rx>world.offset/REGION&&rz===0,'An eastbound move across the equator enters the opposite chart');

  const startingPopulation=globe.totals().creatures+sim.state.creatures.length;
  const births=globe.state.stats.births, deaths=globe.state.stats.deaths;
  globe.advance(sim,8*3600,limit,Infinity,undefined,30);
  const southern=globe.density().filter(c=>c.x>world.offset/2&&c.n>=2);
  assert.ok(southern.length>=5,'Populations settle beyond the original hemisphere');
  assert.ok(globe.state.stats.births>births&&globe.state.stats.deaths>deaths);
  assert.ok(Math.abs(startingPopulation+globe.state.stats.births-births-globe.state.stats.deaths+deaths-globe.totals().creatures-sim.state.creatures.length)<1.6);
  const planetState=JSON.stringify(globe.state);
  const planarAgain=makeRegions(seed,settings,flat,JSON.parse(planetState));
  planarAgain.advance(sim,globe.state.t,limit);
  assert.equal(makeRegions(seed,settings,world,planarAgain.state).totals().creatures,globe.totals().creatures);
  console.log(`Planet passed: ${globe.regionCount()} regions, ${southern.length} populated southern regions, ${globe.totals().creatures} outside the island. Projection, terrain continuity, save preservation and migration conserve population.`);
}finally{await vite.close();}

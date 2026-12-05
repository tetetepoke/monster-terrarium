// マスターモードの自然増加と地域シミュレーションの負荷を分けて計測する。
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server=await createServer({server:{middlewareMode:true,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom'});
try{
  const {terrain,preset}=await server.ssrLoadModule('/src/world.ts');
  const {makeField,SURFACES}=await server.ssrLoadModule('/src/field.ts');
  const {ecosystem,populationLimit}=await server.ssrLoadModule('/src/ecosystem.ts');
  const {makeRegions,REGION}=await server.ssrLoadModule('/src/regions.ts');
  const {islandStep,regionStep}=await server.ssrLoadModule('/src/master-speed.ts');
  const {numericGenes}=await server.ssrLoadModule('/src/genetics.ts');
  const seed=13030, settings=preset(6,seed), land=terrain(seed,settings);
  const field=makeField(seed,settings,land,100), largest=makeField(seed,settings,land,1000);
  const surfaceCounts=Object.fromEntries(SURFACES.map(s=>[s,0]));
  for(let z=-field.radius;z<field.radius;z+=4)for(let x=-field.radius;x<field.radius;x+=4){
    if(field.inField(x,z))surfaceCounts[field.surfaceAt(x,z)]++;
  }
  for(const kind of ['forest','lake','river','rock'])assert.ok(surfaceCounts[kind]>0,kind);
  console.log('Terrain sample, 100×',surfaceCounts);

  const island=ecosystem(seed,land,settings);
  for(let i=0;i<400;i++)island.step(.075,.6);
  const source=JSON.stringify(island.state);
  const natural=makeRegions(seed,settings,field);
  const initial=island.state.creatures.length;
  // 地域の増加を測るため、島の死亡・繁殖を一時停止する。初期移住は実個体から行う。
  const naturalStart=performance.now();
  natural.advance(island,4*3600,populationLimit(island.state),Infinity,undefined,30);
  const grown=natural.totals();
  assert.ok(grown.creatures+island.state.creatures.length>initial*3);
  assert.ok(natural.state.stats.emigrants>0&&natural.state.stats.births>0&&grown.regions>3);
  assert.ok(Math.abs(initial+natural.state.stats.births-natural.state.stats.deaths-grown.creatures-island.state.creatures.length)<=.51);
  assert.ok(natural.state.stats.speciations>0);
  const saved=JSON.stringify(natural.state);
  const shrunk=makeRegions(seed,settings,makeField(seed,settings,land,2),JSON.parse(saved));
  shrunk.advance(island,shrunk.state.t,120);
  assert.equal(makeRegions(seed,settings,field,shrunk.state).totals().creatures,grown.creatures);
  console.log('Natural growth', {initial, final:grown.creatures+island.state.creatures.length, regions:grown.regions, ...natural.state.stats, ms:Math.round(performance.now()-naturalStart)});

  const genes=island.state.creatures.find(c=>c.genes.diet==='plant').genes;
  const g=Object.entries(numericGenes).map(([k,[lo,hi]])=>Math.max(0,Math.min(1,((genes[k]??(lo+hi)/2)-lo)/(hi-lo))));
  // 計算規模を測る固定フィクスチャ。稼働中の世界には投入しない。
  for(const target of [1000,10000,100000,1000000]){
    const f=target<100000?field:largest;
    const cells=[];
    for(let z=-f.radius;z<f.radius;z+=REGION)for(let x=-f.radius;x<f.radius;x+=REGION){
      const rx=Math.floor(x/REGION), rz=Math.floor(z/REGION);
      const surface=f.surfaceAt((rx+.5)*REGION,(rz+.5)*REGION);
      if(!f.inField((rx+.5)*REGION,(rz+.5)*REGION)||!['grass','forest','swamp','beach','desert','snow','rock'].includes(surface))continue;
      cells.push({k:`${rx},${rz}`,plants:10,pops:[]});
    }
    const state={v:1,t:0,density:1,cells,species:[{id:999,name:'負荷試験',born:0,ancestor:null,genes}],stats:{births:0,deaths:0,speciations:0,extinctions:0,emigrants:0,immigrants:0}};
    const load=makeRegions(seed,settings,f,state);
    load.setDensity(target/load.capacity());
    const active=new Set(load.density().map(({x,z})=>`${Math.floor(x/REGION)},${Math.floor(z/REGION)}`));
    const seeded=cells.filter(c=>active.has(c.k));
    for(const [i,c] of seeded.entries())c.pops.push({s:999,n:Math.floor(target/seeded.length)+(i<target%seeded.length?1:0),g:[...g]});
    assert.equal(load.totals().creatures,target);
    const fixture={...island,emigrate:()=>[],admit:()=>undefined};
    const start=performance.now();
    load.advance(fixture,3600,120,Infinity,undefined,30);
    const ms=performance.now()-start;
    assert.ok(load.state.stats.births>0&&load.state.stats.deaths>0);
    assert.ok(Math.abs(target+load.state.stats.births-load.state.stats.deaths-load.totals().creatures)<=.51);
    console.log('Regional load',{target,final:load.totals().creatures,regions:load.totals().regions,ms:Math.round(ms),speed:Math.round(3600000/ms),rssMB:Math.round(process.memoryUsage.rss()/1048576)});
  }

  for(const speed of [100,1000,Infinity]){
    const sim=ecosystem(seed,land,settings,JSON.parse(source));
    const region=makeRegions(seed,settings,field,JSON.parse(JSON.stringify(natural.state)));
    sim.state.elapsed=region.state.t;
    const previous=region.state.stats.births;
    const start=performance.now(), duration=60, step=islandStep(speed);
    const end=region.state.t+duration;
    while(sim.state.elapsed<end)sim.step(step,.6);
    region.advance(sim,sim.state.elapsed,populationLimit(sim.state),Infinity,undefined,regionStep(speed));
    assert.ok(region.state.stats.births>previous);
    console.log('Combined compute, no renderer',{target:String(speed),speed:+(duration*1000/(performance.now()-start)).toFixed(1)});
  }
}finally{
  await server.close();
}

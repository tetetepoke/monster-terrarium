// Phase 1：島の生態系1つの計算の重さ（広さ・個体数ごと）を実測する。
import { createServer } from 'vite';
const server=await createServer({root:process.cwd(),server:{middlewareMode:true,ws:false},optimizeDeps:{noDiscovery:true,include:[]},appType:'custom',logLevel:'silent'});
const {terrain,preset}=await server.ssrLoadModule('/src/world.ts');
const {ecosystem}=await server.ssrLoadModule('/src/ecosystem.ts');
for(const size of [48,72,120]){
  const seed=5150, settings={...preset(0,seed),size,disasters:0}, land=terrain(seed,settings), sim=ecosystem(seed,land,settings);
  let t0=performance.now();
  for(let i=0;i<6000;i++)sim.step(.35,(Math.sin(i/2000)+1)/2);
  const grow=performance.now()-t0;
  t0=performance.now();for(let i=0;i<1000;i++)sim.step(.35,.6);const ms=(performance.now()-t0)/1000;
  const heap=process.memoryUsage().heapUsed/1048576;
  console.log(JSON.stringify({size,creatures:sim.state.creatures.length,food:sim.state.food.length,msPerStep:+ms.toFixed(2),simSecPerRealSec:+(.35/(ms/1000)).toFixed(1),growSec:+(grow/1000).toFixed(0),heapMB:Math.round(heap),stateKB:Math.round(JSON.stringify(sim.state).length/1024)}));
}
await server.close();

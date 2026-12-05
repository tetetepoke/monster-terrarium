import { livestockNames } from './civilization';
import './style.css';
import { MASTER_REACH, biomes, fields, preset } from './world';
import { dayPhase, dayPhaseNames, daylightAt, environment, weatherNames, worldAge, worldHour } from './environment';
import { describe, formOf, personName } from './species';
import { archetype, stageNames } from './bestiary';
import { speciesGuide } from './species-guide';
import { inspector } from './inspector';
import { describeEvent } from './chronicle';
import { CATCHUP_DT, catchUpPlan, duration } from './catchup';
import { capacity, customNames, ecosystem, orderNames } from './ecosystem';
import { makeScene } from './scene';
import { cloneToMaster, load, loadTiles, retire, save, saveTiles, saveWorld, type Snapshot, type Space } from './save';
import type { State } from './ecosystem';
import { makeField } from './field';
import { masterPanel, speedControl } from './master-panel';
import { frameBudget, islandStep, regionStep, speedMeter } from './master-speed';
import { masterDashboard } from './master-dashboard';
import { masterWorlds } from './master-worlds';
import { buildExport } from './export';
import { makeZip } from './zip';
import { addHistory, validHistory, worldStats } from './master-stats';
import { yearLength } from './environment';
import { makeRegions, type Regions } from './regions';
import { makeWorldTiles, type WorldTiles } from './world-tiles';
import { TILE, tileKey, tileOf } from './tile-land';
import { makePlanet, planetSave, validPlanet, type Planet } from './planet';
/**
 * マスターモード（P13）：同じURLのまま、右下のバージョン表示を長押しして切り替える（管理者用の入口）。
 * 選んだモードは端末に覚え、専用の保存領域を使う。古い入口 `?master` も使える。
 */
const MODE_KEY='monsterTerrarium.mode';
const storedMode=()=>{try{return localStorage.getItem(MODE_KEY);}catch{return null;}};
const setMode=(value:'master'|null)=>{try{if(value)localStorage.setItem(MODE_KEY,value);else localStorage.removeItem(MODE_KEY);}catch{/* 保存できなくても今回だけ切り替える */}};
if(new URLSearchParams(location.search).has('master'))setMode('master');
const master=storedMode()==='master'||new URLSearchParams(location.search).has('master'), space:Space=master?'master':'world';
/** モードを切り替えて開き直す（URLの ?master は外す）。 */
function switchMode(next:'master'|null){setMode(next);location.replace(location.pathname);}
{
  // バージョン表示の長押し（1.5秒）で、通常モードとマスターモードを切り替える。
  const label=document.getElementById('build-version');
  let timer=0;
  const cancel=()=>window.clearTimeout(timer);
  label?.addEventListener('pointerdown',()=>{cancel();timer=window.setTimeout(()=>{
    if(window.confirm(master?'通常モードに戻りますか？\n（マスターモードの世界は残ります）':'マスターモード（管理者用の大規模シミュレーション）に切り替えますか？\n（通常の世界は変わりません）'))switchMode(master?null:'master');
  },1500);});
  for(const type of ['pointerup','pointerleave','pointercancel'])label?.addEventListener(type,cancel);
  if(label){label.style.pointerEvents='auto';label.style.userSelect='none';label.style.webkitUserSelect='none';label.style.touchAction='none';}
}

function get<T extends HTMLElement>(id:string){return document.getElementById(id) as T;}
const homeView=get<HTMLButtonElement>('home-view'), followLabel=get('following');
const host=get('view'), setup=get('setup'), status=get('status'), hint=get('hint'), clock=get('clock'), event=get('event'), census=get('census');
const biome=get<HTMLSelectElement>('biome'), settingsPanel=get('settings');
const form=setup.querySelector('form')!;
const create=form.querySelector('button')!;
const meteorButton=get<HTMLButtonElement>('meteor-button'), gameOver=get('game-over');
const guideButton=get<HTMLButtonElement>('guide-button');
// 世界の歴史（PROJECT LIVING WORLD Phase 9）：年表と、前回の観察からの出来事。
const historyButton=get<HTMLButtonElement>('history-button'), historyDialog=get<HTMLDialogElement>('history');
let recentFrom:number|undefined;
function openHistory(){
  if(!snapshot)return;
  const st=sim?.state??snapshot.state, seed=snapshot.seed;
  const speciesName=(id?:number)=>st.species.find(s=>s.id===id)?.name??st.speciesArchive?.find(s=>s.id===id)?.name??'ある種族';
  const town=(id?:number)=>{const t=st.settlements?.find(x=>x.id===id);if(!t)return 'ある集落';const n=(st.settlements??[]).filter(x=>x.species===t.species&&x.id<=t.id).length;return `${speciesName(t.species)}の第${n}集落`;};
  const when=(t:number)=>{const m=Math.floor(t/60);return m<60?`${m}分`:`${Math.floor(m/60)}時間${m%60}分`;};
  const line=(e:{t:number})=>{const text=describeEvent(e as never,{species:speciesName,town});return text?`<li><time>${when(e.t)}</time>${text}</li>`:'';};
  const all=(st.chronicle??[]).slice().reverse();
  get('history-list').innerHTML=all.map(line).join('')||'<li>まだ大きな出来事はありません。</li>';
  const recent=recentFrom===undefined?[]:all.filter(e=>e.t>recentFrom!);
  const box=get('history-recent');box.hidden=!recent.length;box.querySelector('ol')!.innerHTML=recent.map(line).join('');
  void seed;
  historyDialog.showModal();
}
historyButton.addEventListener('click',openHistory);
const openGuide=speciesGuide(get<HTMLDialogElement>('species-guide'),guideButton);
let ending=false;
guideButton.addEventListener('click',()=>{if(snapshot&&!ending)openGuide(snapshot.state,snapshot.settings);});
const randomSeed=crypto.getRandomValues(new Uint32Array(1))[0];
let settings=preset(0,randomSeed), snapshot:Snapshot|undefined, sim:ReturnType<typeof ecosystem>|undefined;
let activity=0,last=0,accumulator=0,daylight=1, notifyUntil=0, saving=false;
let wake:WakeLockSentinel|undefined;
/** 閉じていた間の早送りの進み具合。 */
let regions:Regions|undefined;
/** 大規模世界の生態系タイル（Phase 2）。平らなフィールドのとき、島の外の生命を個体単位で動かす。 */
let worldTiles:WorldTiles|undefined, savedTiles:Record<string,State>|undefined, tilesSavedAt=0;
/** 分岐した世界へ切り替え中（P13-08）。古い世界を書き込まないよう自動保存を止める。 */
let switching=false;
/** マスターモードの速度（P13-05）。開くたびに1倍から始める（保存しない）。 */
let speed=1, speedUi:ReturnType<typeof speedControl>|undefined, lastDraw=0;
const meter=speedMeter();
/** 管理画面の計測（P13-07）：FPS、島の計算の歩数、地域の計算回数（直近1秒）。 */
const perf={frames:0,steps:0,fps:0,stepsPerSecond:0,regionWork:0,at:0};
/** 負荷の見張り（P13-10）：重いフレームが続いた回数。 */
let heavy=0;
let catching:{left:number;total:number;seconds:number;births:number;deaths:number}|undefined, hiddenAt=0;
function startCatchUp(gapMs:number){
  const plan=catchUpPlan(gapMs);
  if(!plan.steps||!sim||!snapshot)return;
  const {births,deaths}=snapshot.state.history;
  catching={left:plan.steps,total:plan.steps,seconds:plan.seconds,births,deaths};
  recentFrom=snapshot.state.elapsed;
}
let heard:{generation:number;births:number;empty:boolean;species:Set<number>}|undefined, quietUntil=0, lastCivic=-1;
/** 生態系の出来事のうち、観察者に伝える価値があるものだけを穏やかに通知する。 */
function announce(){
  if(!snapshot)return;
  const {history,creatures,species}=snapshot.state;
  const alive=new Set(species.filter(s=>s.extinct===undefined).map(s=>s.id));
  const now={generation:history.generation,births:history.births,empty:creatures.length===0&&(!master||!regions?.totals().creatures),species:alive};
  if(!heard){heard=now;lastCivic=history.log.reduce((m,e)=>Math.max(m,e.t),0);return;}
  if(Date.now()<quietUntil)return;
  const born=species.find(s=>alive.has(s.id)&&!heard!.species.has(s.id));
  const lost=species.find(s=>heard!.species.has(s.id)&&!alive.has(s.id));
  // 文明の出来事（道具・最初の住居・集落）。記録の時刻で新しいものだけを拾う。
  const civic=history.log.find(e=>e.t>lastCivic&&(e.type==='relocation'||e.type==='nestReuse'||e.type==='contest'||(e.type==='death'&&e.cause==='territory')||e.type==='epidemic'||e.type==='epidemicEnd'||e.type==='disaster'||e.type==='tools'||e.type==='settlement'||e.type==='abandoned'||e.type==='trade'||e.type==='friendship'||e.type==='raid'||e.type==='custom'||e.type==='festival'||e.type==='frontier'||e.type==='weapons'||e.type==='leader'||e.type==='fenced'||e.type==='house'||e.type==='livestock'||e.type==='harvest'||e.type==='field'||e.type==='castle'||e.type==='clash'||e.type==='catch'||(e.type==='crop'&&!history.log.some(o=>o.type==='crop'&&o.other===e.other&&o.t<e.t))||(e.type==='order'&&!history.log.some(o=>o.type==='order'&&o.other===e.other&&o.order===e.order&&o.t<e.t&&e.t-o.t<900))||e.type==='cooking'||(e.type==='cave'&&!history.log.some(o=>o.type==='cave'&&o.species===e.species&&o.t<e.t))||(e.type==='dwelling'&&!history.log.some(o=>o.type==='dwelling'&&o.species===e.species&&o.t<e.t))));
  const nameOf=(id?:number)=>species.find(s=>s.id===id)?.name??'ある種族';
  // 集落の呼び名：種族名＋その種族の何番目の集落か（例「アムゴの第2集落」）。
  const townOf=(id?:number)=>{
    const town=snapshot!.state.settlements?.find(t=>t.id===id);
    if(!town)return 'ある集落';
    const order=(snapshot!.state.settlements??[]).filter(t=>t.species===town.species&&t.id<=town.id).length;
    return `${nameOf(town.species)}の第${order}集落`;
  };
  let message='', told:'born'|'lost'|'civic'|'other'='other';
  if(now.empty&&!heard.empty)message='この世界から生命の姿が消えました';
  else if(civic){
    told='civic';
    message=civic.type==='relocation'? `「${nameOf(civic.species)}」が餌を求めて巣を移しました`:
      civic.type==='nestReuse'?`「${nameOf(civic.species)}」が空いた巣を使い始めました`:
      civic.type==='contest'?'餌場や巣をめぐる争いが起きました':
      civic.type==='death'?'縄張り争いで生命が失われました':
      civic.type==='epidemic'?`種族「${nameOf(civic.species)}」で病気が流行しています`:
      civic.type==='epidemicEnd'?`種族「${nameOf(civic.species)}」の病気の流行が収まりました`:
      civic.type==='disaster'?(civic.disaster==='flood'?'洪水が起きました':civic.disaster==='eruption'?'火山が噴火しました':'山火事が起きました'):
      civic.type==='tools'?`種族「${nameOf(civic.species)}」が道具を使い始めました`:
      civic.type==='dwelling'?`種族「${nameOf(civic.species)}」が住居を建てました`:
      civic.type==='settlement'?`種族「${nameOf(civic.species)}」の集落が生まれました`:
      civic.type==='trade'?`「${townOf(civic.id)}」と「${townOf(civic.other)}」のあいだで交流が始まりました`:
      civic.type==='friendship'?`「${townOf(civic.id)}」と「${townOf(civic.other)}」が親しくなりました`:
      civic.type==='raid'?`「${townOf(civic.id)}」の者が「${townOf(civic.other)}」の蓄えを奪いました`:
      civic.type==='custom'?`「${townOf(civic.other)}」の${customNames[civic.custom!]}が「${townOf(civic.id)}」に伝わりました`:
      civic.type==='frontier'?(civic.species!==undefined?`種族「${nameOf(civic.species)}」が新しい土地を切り開きました（島が広がりました）`:'エサを求めた生き物たちが、新しい土地へ踏み出しました（島が広がりました）'):
      civic.type==='cave'?`種族「${nameOf(civic.species)}」が丘に洞穴を掘りました`:
      civic.type==='weapons'?`種族「${nameOf(civic.species)}」が木と石で武器を作りました`:
      civic.type==='cooking'?`種族「${nameOf(civic.species)}」が獲物を火で焼いて食べるようになりました`:
      civic.type==='leader'?`「${townOf(civic.other)}」で「${personName(civic.id,snapshot!.seed)}」がリーダーになりました`:
      civic.type==='order'?`リーダー「${personName(civic.id,snapshot!.seed)}」が${orderNames[civic.order??'hunt']}を指示しました（${townOf(civic.other)}）`:
      civic.type==='fenced'?`「${townOf(civic.id)}」のまわりに柵ができあがりました`:
      civic.type==='livestock'&&civic.livestock?`「${townOf(civic.id)}」で${livestockNames[civic.livestock]}を飼い始めました`:
      civic.type==='harvest'?`「${townOf(civic.id)}」で初めて${civic.harvest==='egg'?'卵':'牛乳'}がとれました`:
      civic.type==='house'?`「${townOf(civic.other)}」に大きな家が建ちました`:
      civic.type==='field'?`🌱 「${townOf(civic.other)}」に畑ができました`:
      civic.type==='crop'?`🥕 「${townOf(civic.other)}」で初めて野菜が収穫されました`:
      civic.type==='castle'?`🏯 「${townOf(civic.other)}」に城が完成しました`:
      civic.type==='catch'?`🎣 種族「${nameOf(civic.species)}」が釣りで魚をとりました`:
      civic.type==='clash'?`⚔️ 「${townOf(civic.id)}」と「${townOf(civic.other)}」が近すぎて、境で争いが起きています`:
      civic.type==='festival'?`「${townOf(civic.id)}」で${customNames[civic.custom??'dance']}の祭りが始まりました`:
      `「${nameOf(civic.species)}」の集落が無人になりました`;
  }
  else if(born){
    told='born';
    const parent=species.find(s=>s.id===born.ancestor);
    const form=archetype(formOf(born.key)), stage=form?.primate??0;
    // 人間への系統（原人より先）は特別に伝える。
    message=born.ancestor===null?`${form?.emoji??''} 島の外から「${born.name}」（${form?form.name+'のなかま':describe(born.key)}）がやってきました`:
      stage>=3&&!(parent&&parent.key===born.key)?`${form!.emoji} ついに${stageNames[stage]}が現れました ― 種族「${born.name}」`:
      parent&&parent.key===born.key?`「${parent.name}」から新しい種族「${born.name}」が分かれました`:`新しい種族「${born.name}」が誕生しました（${describe(born.key)}）`;
  }
  else if(lost){told='lost';message=`種族「${lost.name}」が絶滅しました`;}
  else if(now.generation>heard.generation)message=`第${now.generation}世代の生命体が誕生しました`;
  else if(now.births>0&&heard.births===0)message='新しい生命が誕生しました';
  // 一度に一つずつ伝える。伝えなかった出来事は次の機会に回す。
  if(told==='civic')lastCivic=civic!.t;
  const known=new Set(heard.species);
  if(told==='born')known.add(born!.id);
  if(told==='lost')known.delete(lost!.id);
  heard={...now,generation:told==='other'?now.generation:heard.generation,births:told==='other'?now.births:heard.births,
    species:told==='other'&&!born&&!lost?alive:known};
  if(message){notice(message);quietUntil=Date.now()+12000;}
}
function notice(message:string){
  event.textContent=message;notifyUntil=Date.now()+5800;
}
async function keepAwake(){
  if(!snapshot||document.hidden||wake&&!wake.released)return;
  try{wake=await navigator.wakeLock?.request('screen');}catch{/* The platform may disable wake locks. */}
}
async function persist(){
  // 早送りの途中では保存しない（閉じても次回、元の時刻から早送りをやり直せるように）。
  if(!snapshot||saving||catching||ending||switching)return;
  saving=true;
  snapshot.saved=Date.now();
  try{await save(snapshot,false,space);}catch{notice('保存できませんでした。次の自動保存で再試行します。');}
  finally{saving=false;}
}
const dates=new Intl.DateTimeFormat('ja-JP',{month:'long',day:'numeric',weekday:'short'});
const times=new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function updateTime(now:number){
  const date=new Date(now);
  const length=snapshot?.settings.day??24;
  const hour=worldHour(date,snapshot?.born??now,snapshot?length:24);
  daylight=daylightAt(hour);
  if(!snapshot)return;
  get('time').textContent=times.format(date);
  const env=environment(snapshot.seed,snapshot.settings,snapshot.state.elapsed);
  get('date').textContent=`${dates.format(date)}　${env.season}・${weatherNames[env.weather]} ${Math.round(env.temperature)}℃`;
  // 世界の中の昼夜（描画と同じ世界の時計）。現実の時計とは別に小さく添える。
  const phase=dayPhase(hour);
  const phaseLabel=get('phase');phaseLabel.textContent=`世界は${dayPhaseNames[phase]}`;phaseLabel.dataset.phase=phase;
  const age=worldAge(snapshot.settings,snapshot.state.elapsed);
  get('age').textContent=`世界の経過 ${age.days}日${age.hours}時間${age.minutes}分`;
  clock.style.setProperty('--shift',`${Math.floor(now/60000)%5*2}px`);
  clock.style.opacity=String(.67+daylight*.28);
  census.style.opacity=String(.6+daylight*.3);
  // 生命の数と最新の世代。観察のための表示で、操作は伴わない。
  // マスターモードでは、島の外の個体群も合わせた数を出す。
  const outerTotals=master?regions?.totals():undefined;
  get('population').textContent=`生命 ${(snapshot.state.creatures.length+(outerTotals?.creatures??0)).toLocaleString()}`;
  const kinds=outerTotals?new Set([...snapshot.state.species.filter(s=>s.extinct===undefined).map(s=>s.id),...outerTotals.bySpecies.keys()]).size:snapshot.state.species.filter(s=>s.extinct===undefined).length;
  const towns=(snapshot.state.settlements??[]).filter(t=>t.abandoned===undefined).length;
  get('generation').textContent=`${kinds}種族${towns?`・集落${towns}`:''}・第${snapshot.state.history.generation}世代まで`;
  if(now>notifyUntil)event.textContent='';
}
/** マスターモードの始め方を選ぶ（P13-01）：通常の世界の複製か、土地を選んで新しく作るか。 */
function chooseMasterStart(){
  return new Promise<'clone'|'new'>(resolve=>{
    const dialog=document.createElement('dialog');
    Object.assign(dialog.style,{width:'min(90vw, 380px)',border:'0',borderRadius:'14px',padding:'16px',font:'14px/1.5 system-ui',color:'#191919',background:'#ffffff'});
    const title=document.createElement('h2');title.textContent='マスターモードの始め方';title.style.cssText='margin:0 0 6px;font-size:17px';
    const note=document.createElement('p');note.textContent='どちらを選んでも、通常の世界は変わりません。';note.style.cssText='margin:0 0 10px;font-size:12px;color:#666';
    const pick=(label:string,value:'clone'|'new',primary:boolean)=>{const b=document.createElement('button');b.type='button';b.textContent=label;
      b.style.cssText=`display:block;width:100%;margin:6px 0;padding:11px;border-radius:10px;border:0;text-align:center;font-weight:600;background:${primary?'#2f4a3e':'#e6ebe8'};color:${primary?'#fff':'#191919'}`;
      b.addEventListener('click',()=>{dialog.close();dialog.remove();resolve(value);});return b;};
    dialog.append(title,note,pick('新しい世界をつくる（土地を選ぶ）','new',true),pick('通常の世界を複製して始める','clone',false));
    dialog.addEventListener('cancel',e=>e.preventDefault());
    document.body.append(dialog);dialog.showModal();
  });
}
async function start(){
  let scene:ReturnType<typeof makeScene>;
  try{scene=makeScene(host);}catch{status.textContent='このブラウザでは WebGL 2 を利用できません。';return;}
  // カメラ：初期視点に戻るボタンと、追尾中の表示。
  homeView.addEventListener('click',()=>scene.resetView());
  // 個体観察画面（PROJECT LIVING WORLD Phase 9）：追尾中の表示を押すと開く。
  const inspect=inspector(get<HTMLDialogElement>('inspector'),()=>sim&&snapshot?{state:sim.state,seed:snapshot.seed}:undefined,id=>scene.follow(id));
  followLabel.addEventListener('click',()=>{const id=scene.following;if(id!==undefined)inspect.open(id);});
  setInterval(()=>inspect.refresh(),1000);
  scene.onFollow(id=>{
    followLabel.hidden=id===undefined;
    if(id!==undefined){
      const name=scene.nameOf(id), family=scene.familyOf(id);
      // 家族で暮らしていれば、家の名前と家族の人数も出す。
      const home=family&&snapshot?`・${personName(family.home+5000,snapshot.seed)}家（${family.size}人）`:'';
      const who=snapshot?(sim?.state.favorites?.find(f=>f.id===id)?.name??personName(id,snapshot.seed)):'';
      followLabel.textContent=(name?`「${who}」（${name}）を追尾中`:'追尾中')+home+' ▸ くわしく';
    }
  });
  const flatGestures=hint.textContent;
  let gestureTimer=0;
  function showGestures(){
    // 観察の始めに、操作方法を数秒だけ表示する。
    hint.hidden=false;clearTimeout(gestureTimer);gestureTimer=window.setTimeout(()=>{hint.hidden=true;},7000);
  }
  if(master){
    const badge=document.createElement('div');badge.id='master-badge';badge.textContent='MASTER MODE';
    Object.assign(badge.style,{position:'fixed',left:'50%',top:'max(10px, env(safe-area-inset-top))',transform:'translateX(-50%)',zIndex:'30',padding:'3px 10px',borderRadius:'999px',background:'rgba(120,40,40,.82)',color:'#fff',font:'600 11px/1.4 system-ui',letterSpacing:'.12em',pointerEvents:'none'});
    document.body.append(badge);
  }
  try{
    // マスターモードは、まだ世界がなければ通常の世界を複製して始める（元の世界には書き込まない）。
    if(master){
      // マスターの世界がまだなければ、通常の世界を複製するか、新しく土地を選んで作るかを選ぶ。
      const had=await load('master');
      if(had)snapshot=had;
      else if(await load('world').catch(()=>undefined)&&await chooseMasterStart()==='clone'){snapshot=await cloneToMaster();if(snapshot)notice('通常の世界を複製してマスターモードを始めました（元の世界は変わりません）');}
    }
    else snapshot=await load();
  }catch{status.textContent='世界の保存データを読み込めません。ブラウザのストレージを確認してください。';return;}
  status.textContent='';
  let previewRequest=0;
  function preview(){
    cancelAnimationFrame(previewRequest);
    previewRequest=requestAnimationFrame(()=>scene.build(randomSeed,settings));
  }
  let builtFrontier=0, builtGrowth=0;
  let builtMarks:Snapshot['state']['landMarks'];
  /** 開拓で島が広がったら、地形の描画を作り直す（段階10）。 */
  function regrow(){
    if(!sim||!snapshot)return;
    const expanded=(sim.state.frontier??0)!==builtFrontier||(sim.state.landGrowth??0)!==builtGrowth;
    if(!expanded&&sim.state.landMarks===builtMarks)return;
    builtFrontier=sim.state.frontier??0;builtMarks=sim.state.landMarks;builtGrowth=sim.state.landGrowth??0;
    const land=scene.build(snapshot.seed,snapshot.settings,builtFrontier,builtMarks,sim.state.lobes,sim.state.master?MASTER_REACH:undefined);
    if(expanded)sim=ecosystem(snapshot.seed,land,snapshot.settings,sim.state);
    scene.observe(sim.state);
    if(expanded){shownLand=land;applyField(land);}
  }
  /** マスターモード：保存した倍率でフィールドを広げて表示する（P13-02）。島が広がったら作り直す。 */
  /** カメラが見ている地点から60m以内のタイル（細かい刻みで計算する）。 */
  function observedTiles(){
    const look=scene.lookPoint(), out=new Set<string>(), r=Math.ceil(60/TILE), {ix,iz}=tileOf(look.x,look.z);
    for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)out.add(tileKey(ix+a,iz+b));
    return out;
  }
  let shownLand:ReturnType<typeof scene.build>|undefined, planet:Planet|undefined, changingPlanet=false;
  function applyField(land:ReturnType<typeof scene.build>){
    if(!master||!snapshot||!sim)return;
    const m=sim.state.master!;
    const planetSettings=validPlanet(m.planet)&&m.planet.active?m.planet:undefined;
    planet=planetSettings?makePlanet(snapshot.seed,snapshot.settings,land,planetSettings):undefined;
    // 自動（省略時）では、少なくとも5倍のフィールドから始める。
    if(!planet&&m.auto!==false&&m.scale<5){m.scale=5;window.setTimeout(()=>void persist(),0);}
    const field=!planet&&m.scale>1?makeField(snapshot.seed,snapshot.settings,land,m.scale):undefined;
    scene.setField(field);
    const terrain=planet??field;
    if(field&&!planet){
      // 平らなフィールド：島の外も島と同じ生態系（タイル）で、個体単位で動かす。統計の個体群があれば一度だけ個体に渡す。
      const s=sim, island={get state(){return s.state;},walkable:(x:number,z:number,r?:number)=>land.walkable(x,z,r),swimmable:(x:number,z:number)=>land.swimmable(x,z),inIsland:(x:number,z:number)=>field.inIsland(x,z),edgeAt:(a:number)=>land.edgeAt(a)};
      worldTiles=makeWorldTiles(snapshot.seed,snapshot.settings,field,island,worldTiles?.snapshot()??savedTiles);
      if(m.regions){worldTiles.adoptRegions(m.regions);m.regions=undefined;window.setTimeout(()=>void persist(),0);}
      regions=worldTiles.view() as unknown as Regions;
      scene.setCrowd(undefined);scene.setLiving((x,z,range)=>worldTiles?.near(x,z,range)??[]);
    }else{
      worldTiles=undefined;scene.setLiving(undefined);
      regions=terrain?makeRegions(snapshot.seed,snapshot.settings,terrain,m.regions):undefined;
      if(regions){
        if(!m.regions)regions.state.t=sim.state.elapsed;
        m.regions=regions.state;
      }
    }
    const groups:Parameters<typeof scene.setCrowd>[0]=regions&&!worldTiles?(x,z,range)=>regions!.near(x,z,range):undefined;
    if(!worldTiles)scene.setCrowd(field?groups:undefined);
    scene.setPlanet(planet,groups,()=>regions?.density()??[]);
    meteorButton.hidden=!!planet;
    homeView.setAttribute('aria-label',planet?'惑星全体の表示に戻る':'初期視点に戻す');
    homeView.title=homeView.getAttribute('aria-label')!;
    const badge=document.getElementById('master-badge');
    if(badge)badge.textContent=planet?'惑星モード':'MASTER MODE';
    hint.textContent=planet?'スワイプで回転 · ピンチで拡大 · 生き物をタップして追跡':flatGestures;
  }
  async function togglePlanet(){
    if(!sim||!snapshot||!shownLand||changingPlanet||catching||ending)return false;
    changingPlanet=true;
    const m=sim.state.master!, previous=m.planet;
    try{
      if(!validPlanet(m.planet)){
        await saveWorld(snapshot,'惑星モード移行前の自動保存');
        m.planet=planetSave(shownLand,m.scale,m.regions);
      }else m.planet={...m.planet,active:!m.planet.active};
      applyField(shownLand);
      if(speed===Infinity){speed=0;speedUi?.set(0);accumulator=0;}
      await persist();
      showGestures();
      return true;
    }catch{
      if(m.planet!==previous){m.planet=previous;applyField(shownLand);}
      notice('惑星モードに切り替えられませんでした。世界の保存を確認してください。');
      return false;
    }finally{changingPlanet=false;}
  }
  function observe(){
    if(!snapshot)return;
    builtFrontier=snapshot.state.frontier??0;builtMarks=snapshot.state.landMarks;builtGrowth=snapshot.state.landGrowth??0;
    // マスターモードの印を先につけ、生態系がマスターの開拓の設定で動くようにする。
    if(master)snapshot.state.master??={scale:1};
    const land=scene.build(snapshot.seed,snapshot.settings,builtFrontier,builtMarks,snapshot.state.lobes,master?MASTER_REACH:undefined);
    sim=ecosystem(snapshot.seed,land,snapshot.settings,snapshot.state);
    scene.observe(sim.state);scene.setPreview(false);
    if(master){
      sim.state.master??={scale:1};
      shownLand=land;applyField(land);
      masterPanel(()=>sim?.state.master?.scale??1,scale=>{
          if(!sim||!shownLand)return;
          const old=sim.state.master!;
          sim.state.master=scale===0?{...old,auto:true,scale:Math.max(5,old.scale)}:{...old,auto:false,scale};
          applyField(shownLand);void persist();
        },
        {get:()=>regions?.state.density??1,set:v=>{regions?.setDensity(v);void persist();},capacity:()=>regions?.capacity(),outer:()=>regions?.totals().creatures},
        ()=>sim?.state.master?.auto!==false,()=>{switching=true;void persist().finally(()=>switchMode(null));},
        {active:()=>Boolean(planet),toggle:togglePlanet});
      speedUi=speedControl(value=>{speed=value;accumulator=0;});
      if(sim.state.master&&!validHistory(sim.state.master.history))sim.state.master.history=[];
      // 世界の保存と分岐（P13-08）。保存の前に今の状態を書き込む。
      masterWorlds(()=>snapshot,async()=>{await persist();},notice,()=>{switching=true;},async()=>{
        // Roblox用の書き出し（P13-09）：JSON をまとめた ZIP をダウンロードする。
        if(!snapshot||!shownLand)return;
        const stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,13), id=`${sim?.state.master?.branch?.from??'WORLD'}_${stamp}`;
        const zip=makeZip(buildExport(snapshot,shownLand,id,regions));
        const url=URL.createObjectURL(new Blob([zip.buffer as ArrayBuffer],{type:'application/zip'})), a=document.createElement('a');
        a.href=url;a.download=`monster-terrarium-${id}.zip`;document.body.append(a);a.click();a.remove();
        window.setTimeout(()=>URL.revokeObjectURL(url),30000);
        notice(`書き出しました（${(zip.length/1048576).toFixed(1)}MB）`);
      },async()=>{
        // 新しい世界をつくる：今の世界を保存し、マスターの今の世界を片づけて、土地を選ぶ画面から始める。
        if(!snapshot)return;
        await persist();await saveWorld(snapshot,'新しい世界の前の自動保存');
        switching=true;await retire(snapshot,'master');
        location.replace(location.pathname);
      });
      masterDashboard({
        stats:()=>sim&&snapshot?worldStats(sim.state,snapshot.settings,regions):undefined,
        drawn:()=>speed===Infinity?0:scene.drawnCount(),
        observeRegion:(x,z)=>{
          if(!scene.observeRegion(x,z))return false;
          if(speed===Infinity){speed=0;accumulator=0;speedUi?.set(0);}
          return true;
        },
        breeding:()=>{
          const failures=sim?.breedingFailures, outer=regions?.rejected;
          return [
            {label:'上限',value:failures?.limit??0},{label:'食料',value:failures?.food??0},
            {label:'獲物',value:failures?.prey??0},{label:'確率',value:failures?.chance??0},
            {label:'飼育枠',value:failures?.nest??0},{label:'相手',value:outer?.mate??0},
            {label:'食料',value:outer?.food??0},{label:'縄張り',value:outer?.space??0}
          ];
        },
        history:()=>sim?.state.master?.history??[],
        density:()=>regions?.density()??[],
        radius:()=>planet?planet.offset+planet.hemisphere:regions?Math.sqrt(sim?.state.master?.scale??1)*(shownLand?.half??36):(shownLand?.half??36),
        yearSeconds:()=>snapshot?yearLength(snapshot.settings):1,
        performance:()=>({fps:perf.fps,memory:(performance as Performance&{memory?:{usedJSHeapSize:number}}).memory?.usedJSHeapSize,stepsPerSecond:perf.stepsPerSecond,regionWork:perf.regionWork,speed:meter.get(),target:speed})
      });
    }
    startCatchUp(Date.now()-snapshot.saved);
    setup.hidden=true;hint.hidden=true;clock.hidden=false;census.hidden=false;meteorButton.hidden=!!planet;guideButton.hidden=false;historyButton.hidden=false;homeView.hidden=false;
    showGestures();
    updateTime(Date.now());void keepAwake();
  }
  if(snapshot){
    // マスターモード：生態系タイル（島の外の個体）を先に読み込む。
    if(master)savedTiles=await loadTiles(snapshot.born).catch(()=>({})) as Record<string,State>;
    observe();
  }
  else{
    scene.build(randomSeed,settings);setup.hidden=false;hint.hidden=false;
    biomes.forEach((name,i)=>biome.add(new Option(name,String(i))));
    function renderSettings(){
      settingsPanel.replaceChildren();
      for(const [key,title,min,max,,unit] of fields){
        const label=document.createElement('label'), span=document.createElement('span');
        const value=document.createElement('span'), input=document.createElement('input');
        span.textContent=title;value.textContent=settings[key]+unit;
        input.type='range';input.min=String(min);input.max=String(max);input.value=String(settings[key]);input.setAttribute('aria-label',title);
        input.addEventListener('input',()=>{settings[key]=Number(input.value);value.textContent=input.value+unit;preview();});
        label.append(span,value,input);settingsPanel.append(label);
      }
    }
    biome.addEventListener('change',()=>{settings=preset(Number(biome.value),randomSeed);renderSettings();preview();});
    renderSettings();
    form.addEventListener('submit',async e=>{
      e.preventDefault();create.disabled=true;
      const inputs=form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select');
      inputs.forEach(input=>input.disabled=true);
      cancelAnimationFrame(previewRequest);
      const land=scene.build(randomSeed,settings);
      const world=ecosystem(randomSeed,land,settings);
      const now=Date.now();
      const data:Snapshot={version:4,seed:randomSeed,settings:{...settings},born:now,saved:now,state:world.state};
      try{await save(data,true,space);}catch{
        notice('世界を保存できませんでした。別のタブやストレージを確認してください。');create.disabled=false;inputs.forEach(input=>input.disabled=false);return;
      }
      snapshot=data;observe();notice('世界が誕生しました');
    });
  }
  const fallSeconds=2.6, impactSeconds=.9;
  let endingElapsed=0;
  async function finishWorld(active:Snapshot){
    try{await retire(active,space);}catch{
      ending=false;
      clock.hidden=false;census.hidden=false;meteorButton.hidden=false;guideButton.hidden=false;historyButton.hidden=false;
      scene.clearMeteor();
      notice('世界を退避保存できませんでした。再読み込みしてからお試しください。');
      return;
    }
    snapshot=undefined;sim=undefined;
    gameOver.hidden=false;
    window.setTimeout(()=>location.reload(),2400);
  }
  meteorButton.addEventListener('click',()=>{
    if(!snapshot||ending||catching)return;
    if(!window.confirm('隕石を落として、この世界を終わらせますか？\n最後の状態を退避保存したあと、新しい世界の初期設定に戻ります。'))return;
    ending=true;endingElapsed=0;
    meteorButton.hidden=true;guideButton.hidden=true;historyButton.hidden=true;clock.hidden=true;census.hidden=true;event.textContent='';
    scene.startMeteor();
  });
  function frame(now:number){
    // 高速時は描画フレームを待たず、予算内の計算をイベントループに戻しながら続ける。
    if(master&&sim&&speed>5&&!ending&&!catching&&!document.hidden)window.setTimeout(()=>frame(performance.now()),0);
    else requestAnimationFrame(frame);
    const dt=Math.min(.3,(now-(last||now))/1000);last=now;
    if(ending){
      if(document.hidden)return;
      if(endingElapsed<fallSeconds+impactSeconds){
        endingElapsed+=dt;
        scene.draw(now,daylight,Math.min(1,endingElapsed/fallSeconds),Math.max(0,(endingElapsed-fallSeconds)/impactSeconds));
        if(endingElapsed>=fallSeconds+impactSeconds&&snapshot)void finishWorld(snapshot);
      }
      return;
    }
    if(now-activity>800){activity=now;updateTime(Date.now());if(!catching)announce();}
    if(document.hidden)return;
    meteorButton.disabled=Boolean(catching);
    if(catching&&sim&&snapshot){
      // 早送り：1フレームあたり約25ミリ秒ぶん計算し、残りの時間で描画する。
      const until=performance.now()+25;
      while(catching.left>0&&performance.now()<until){sim.step(CATCHUP_DT,daylight);catching.left--;}
      if(master&&worldTiles)worldTiles.advance(sim.state.elapsed,daylight,6,observedTiles());
      else if(master&&regions&&snapshot)regions.advance(sim,sim.state.elapsed,capacity(sim.state,snapshot.settings),6,scene.following,30);
      regrow();
      status.textContent=`留守のあいだの時間を進めています… ${Math.floor((1-catching.left/catching.total)*100)}%`;
      if(catching.left<=0){
        const {history}=snapshot.state, born=history.births-catching.births, ended=history.deaths-catching.deaths;
        status.textContent='';
        // 前回の観察からの出来事は、歴史の画面の上にまとめる。
        const more=(snapshot.state.chronicle??[]).some(e=>e.t>(recentFrom??Infinity))?'（出来事は「歴史」で）':'';
        notice((born||ended?`留守のあいだ（${duration(catching.seconds)}）に ${born}体が生まれ、${ended}体が生涯を終えました`:`留守のあいだの${duration(catching.seconds)}が過ぎました`)+more);
        quietUntil=Date.now()+8000;catching=undefined;accumulator=0;void persist();
      }
      scene.draw(now,daylight);
      return;
    }
    if(master&&sim){
      // 高速シミュレーション（P13-05）：固定の時間刻みで、1フレームに計算できる分だけ進める。追いつけない分は捨て、実測の倍率を表示する。
      const step=islandStep(speed);
      if(speed>0){
        if(speed!==Infinity)accumulator+=dt*speed;
        const until=performance.now()+frameBudget(speed);
        while((speed===Infinity||accumulator>=step)&&performance.now()<until){sim.step(step,daylight);accumulator-=speed===Infinity?0:step;perf.steps++;}
        accumulator=Math.min(accumulator,step*2);
      }

      // 安全装置（P13-10）：高速中に重いフレーム（0.25秒以上）が続く、またはメモリが上限に近づいたら、1倍に戻す。
      const memory=(performance as Performance&{memory?:{usedJSHeapSize:number;jsHeapSizeLimit:number}}).memory;
      heavy=speed>1&&speed!==Infinity&&dt>=.25?heavy+1:0;
      if(speed>1&&(heavy>=8||memory&&memory.usedJSHeapSize>memory.jsHeapSizeLimit*.85)){
        speed=1;accumulator=0;heavy=0;speedUi?.set(1);notice('負荷が高いため、速度を1倍に戻しました');
      }
      // 島との出入りは、島の本当の収容力（食料も含む）を基準にする。島が食料で頭打ちになると、外へ出ていく。
      if(worldTiles&&speed>0)worldTiles.advance(sim.state.elapsed,daylight,speed>5?10:6,observedTiles());
      else if(regions&&speed>0)regions.advance(sim,sim.state.elapsed,capacity(sim.state,snapshot!.settings),speed>5?6:4,scene.following,regionStep(speed));
      // 生態系タイルは1分ごとに保存する（世界の本体とは別のキー）。
      if(worldTiles&&snapshot&&!switching&&now-tilesSavedAt>60000){tilesSavedAt=now;void saveTiles(snapshot.born,worldTiles.snapshot()).catch(()=>{});}
      meter.add(now,regions?Math.min(sim.state.elapsed,regions.state.t):sim.state.elapsed);
      speedUi?.update(meter.get());
      // 管理画面の計測と、グラフの履歴（シミュレーションの2分ごと）。
      if(now-perf.at>=1000){const s=(now-perf.at)/1000;perf.fps=perf.frames/s;perf.stepsPerSecond=perf.steps/s;perf.regionWork=(regions?.takeWork()??0)/s;perf.frames=0;perf.steps=0;perf.at=now;}
      const history=sim.state.master?.history;
      if(history&&snapshot&&sim.state.elapsed-(history.at(-1)?.t??-1e9)>=120){
        const st=worldStats(sim.state,snapshot.settings,regions);
        addHistory(history,{t:sim.state.elapsed,total:st.total,species:st.species,civ:st.civilizations});
      }
      regrow();
      // 高速時は描画頻度を抑え、最大速度では描画を止める。
      if(speed!==Infinity&&(speed<=5||now-lastDraw>=100)){lastDraw=now;if(scene.draw(now,daylight))perf.frames++;}
      return;
    }
    accumulator+=dt;
    while(accumulator>=.075){
      sim?.step(.075,daylight);accumulator-=.075;
    }
    regrow();
    scene.draw(now,snapshot?daylight:.94);
  }
  requestAnimationFrame(frame);
  setInterval(()=>{if(!document.hidden)void persist();},15000);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){hiddenAt=Date.now();void persist();}
    else{last=0;void keepAwake();if(hiddenAt&&!catching&&!ending)startCatchUp(Date.now()-hiddenAt);hiddenAt=0;}
  });
  window.addEventListener('pagehide',()=>void persist());
}
// iPhone Safari：ページ自体のピンチ拡大・ダブルタップ拡大・引っぱりスクロールを止める（操作はカメラだけに届ける）。
for(const type of ['gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>e.preventDefault(),{passive:false});
document.addEventListener('touchmove',e=>{if(e.touches.length>1||(e.target as Element|null)?.closest?.('#view'))e.preventDefault();},{passive:false});
let lastTouchEnd=0;
document.addEventListener('touchend',e=>{const now=Date.now();if(now-lastTouchEnd<350&&(e.target as Element|null)?.closest?.('#view'))e.preventDefault();lastTouchEnd=now;},{passive:false});
void start();
if(import.meta.env.PROD&&'serviceWorker' in navigator){
  window.addEventListener('load',()=>{void navigator.serviceWorker.register('./sw.js').catch(console.warn);});
}

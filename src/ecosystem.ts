import type { PlanetSave } from './planet';
import { random, type Point, type Terrain, type Settings } from './world';
import { averageGenes, geneticDistance, inherit, mutationChance } from './genetics';
import { environment } from './environment';
import { SPECIATION, formOf, speciesKey, speciesName, twoGroups, type Species } from './species';
import { acceleration, angleDelta, nextSpeed, turnRate, turnToward } from './steering';
import { chronicle } from './chronicle';
import { enrich, fitTraces, growthFactor, makeTraces, tread, validTraces, weather as weatherTraces, type Carcass, type Traces } from './traces';
import { addRecord, moment, prune, recordDeath, validLineage, type Lineage } from './lineage';
import { avoids, bondWith, closest, fadeBonds, touchBond, validBonds, type Bond } from './bonds';
import { notice, senseProfile, type SenseProfile, type SenseWorld } from './senses';
import { drives as feel, leisureKind, leisureScore, learnTemper, reasonFor, temperament, weigh, type Leisure, type TemperShift } from './mind';
import { fruitTree, MAX_FRUIT, makeNature, TREE_LIFE, TREE_SOLID, type Disaster, type DisasterKind, type Tree } from './nature';
import { findPath, makeGrid, regionOf, type Grid } from './path';
import { applyForm, archetype, archetypeByName, bestiary, canUse, foundingForms, legacyForm } from './bestiary';
import { MASTER_REACH, MAX_LOBES, MAX_REACH, lobeKey, terrain, validLobes, type Lobe } from './world';
import type { RegionState } from './regions';
import type { HistoryPoint } from './master-stats';
import { nextSpeciesId, rememberSpecies, type SpeciesRecord } from './species-archive';
import { claimNest, contestDamage, foodRegrowth, NEST_EMPTY_SECONDS, NEST_HUNGER_SECONDS, vacateNest } from './territory';
import { bodyRadius, bodySize, foodDemand, waterOnly } from './animal-shape';
import { canProvision, CHILD_FEED_RADIUS, feedFrom, MAX_CARRIED_FOOD, MAX_NEST_FOOD, spoil } from './provisioning';
import { foodExperience, knownRisk, rememberSite, type Experience } from './experience';
import { HERD_LIMIT, MIN_HUNT_PARTY, humanLineage, inFormation, livestockKind, predator, type Harvest, type Livestock } from './civilization';
import type { TerrainMark } from './weathering';
export type Genome = {
  head:number; body:number; size:number; eyes:number; eyeSize:number; legs:0|2|4|6|8; legLength:number;
  arms:boolean; wings:number; fins:boolean; tail:number; horns:number; ears:number; fur:number;
  scales:number; shell:number; hue:number; pattern:number; glow:number; speed:number; strength:number;
  cold:number; heat:number; aquatic:number; diet:'plant'|'meat'|'mixed'; metabolism:number;
  intelligence:number; curiosity:number; aggression:number; social:number; fertility:number; lifespan:number;
  /** 病気へのかかりにくさと治りやすさ（段階7で追加。旧データの個体は0.5として読み込む）。 */
  immunity:number;
  /** 図鑑の型の番号（段階11、bestiary.ts）。古い個体は読み込み時に決まる。 */
  form?:number;
};
export type Action = 'walk'|'eat'|'sleep'|'drink'|'explore'|'hunt'|'play'|'flee'|'court'|'follow'|'build'|'sow'|'climb'|'visit'|'celebrate'|'dig'|'cook'|'relocate'|'contest'|'fish'|'fence'|'gather'|'provision'|'pantry'|'hide'|'rally'|'herd'|'pen'|'farm'|'castle'|'collect'|'rest'|'guard'|'watch'|'patrol'|'scavenge';
type Memory = Experience & {food?:Point; danger?:Point; bed?:Point; avoid?:Point[];
  /** 水を飲んだ場所（Phase 3）。見えない水場でも、覚えていれば向かえる。 */
  water?:Point};
export type Creature = Point & {
  id:number; genes:Genome; hunger:number; thirst:number; fatigue:number; age:number; health:number;
  stress:number; alert:number; loneliness:number; temperature:number;
  /** 繁殖欲求（0〜1）。成体で体調が良いと高まる。 */
  fertility:number;
  action:Action; angle:number; moving:boolean; memory:Memory; nocturnal:boolean; target:Point; peer?:number; rethink:number;
  /** 世代番号。初期個体が1。 */
  generation:number;
  /** 家族で住む家（住居の巣のID、段階13）。夫婦と子どもが同じ家に帰って眠る。 */
  home?:number;
  /** 両親のID。初期個体は空。 */
  parents:number[];
  /** 子の数。 */
  offspring:number;
  /** 次に繁殖できるまでの残り時間（シミュレーション秒）。 */
  cooldown:number;
  /** 目的地へ近づけていない時間と、それまでの最短距離。一定を超えたら届かない場所として避ける。 */
  stuck?:number; best?:number;
  /** 障害物をよける側（1 または -1）。同じ側へよけ続け、左右に揺れないようにする。 */
  side?:number;
  /** 種族ID。 */
  species:number;
  /** 病気の重さ（0〜1）。かかっていなければ undefined。 */
  sick?:number;
  /** 病気が治ってから、再びかからない残り時間（シミュレーション秒）。 */
  immune?:number;
  /** 目的地までの経由地点（経路探索の結果）。 */
  path?:Point[];
  /** 飛んでいるか（翼のある個体）。 */
  flying?:boolean;
  /** 登っている木のID（木登りする個体）。 */
  perch?:number;
  /** 訪ねている集落のID（段階9）と、運んでいる蓄え。 */
  visit?:number; carry?:number;
  /** 持ち帰った獲物の肉（段階10）と、焼いている残り時間。 */
  meat?:number; roasting?:number;
  /** 今の速さ（m/s、PROJECT LIVING WORLD Phase 1）。加速度の上限つきで変わる。 */
  velocity?:number;
  /** 経験で変わった性格の分（Phase 2）、今の行動を始めた時刻、行動の理由（実際の判断から作った言葉）、休み方。 */
  temper?:TemperShift; since?:number; why?:string; leisure?:Leisure;
  /** 狩りの段階（Phase 4）：忍び寄る・追う。追い始めた時刻と、諦めたあと次に狩るまでの時刻。 */
  huntPhase?:'stalk'|'chase'; chaseFrom?:number; huntRest?:number;
  /** 最後に遠くの捕食者を見張った時刻（同じ相手に慣れるため）。 */
  watched?:number;
  /** 個体間の関係（Phase 4、相手ごとの信頼・愛着・恐れ・敵意）。 */
  bonds?:Bond[];
  /** 運んでいる資材（段階13）と、資材を集める作業の進み（秒）。 */
  load?:Material; work?:number;
  provisions?:{amount:number; nest:number};
  plantTarget?:true;
  movingNest?:number;
  contestUntil?:number;
  gesture?:{kind:'grief'|'warning'|'kill';until:number};
  hidden?:boolean;
  pen?:number;
  productAt?:number;
};
/** 飛べるか：十分な翼があり、体が小さめ。 */
export const canFly=(g:Genome)=>(g.wings??0)>.5&&g.size<.85;
/** 木に登れるか：腕がある、または力が強く体が小さい。ヒレのある体は登れない。 */
export const canClimb=(g:Genome)=>{
  // 図鑑の霊長類は木に登れる。人類は危険から逃れる際に使う。
  const form=archetype(g.form);
  if(form)return (form.primate??0)>=1&&g.arms&&!g.fins;
  return !g.fins&&(g.arms||(g.strength>.55&&g.size<.75));
};
/** 卵。甲羅や鱗の発達した系統が産む。巣で温められて孵る。 */
export type Egg = Point & {id:number; genes:Genome; parents:number[]; generation:number; species:number; laid:number; hatch:number; warmth:number; nocturnal:boolean; pen?:number};
export const MAX_EGGS=24;
/** 卵が孵るまでの時間（シミュレーション秒、進化速度100%）。 */
export const INCUBATION=100;
/** 卵で産むか：甲羅か鱗が発達した系統。 */
export const oviparous=(g:Genome)=>g.shell>.67||g.scales>.72;
/** 食料になる植物。amount は実りの量（0〜1）。age は芽生えからの時間、bare は食べ尽くされた状態が続いた時間。 */
export type Food = Point & {amount:number; age?:number; bare?:number; water?:boolean};
/** 植物の寿命（シミュレーション秒）。寿命を過ぎると枯れる。種を落として次の世代に置き換わる。 */
export const PLANT_LIFE=1800;
export const MAX_PLANTS=1100;
export type LifeEvent = {t:number; type:'birth'|'death'|'generation'|'extinct'|'species'|'speciesExtinct'|'tools'|'dwelling'|'settlement'|'abandoned'|'disaster'|'epidemic'|'epidemicEnd'|'trade'|'friendship'|'raid'|'custom'|'festival'|'frontier'|'cave'|'weapons'|'cooking'|'relocation'|'nestReuse'|'contest'|'arrival'|'leader'|'order'|'fenced'|'house'|'livestock'|'harvest'|'field'|'castle'|'clash'|'catch'|'crop'; id:number; generation:number; cause?:'age'|'hunger'|'thirst'|'predation'|'climate'|'disaster'|'disease'|'territory'; species?:number; disaster?:DisasterKind; other?:number; custom?:Custom; order?:OrderKind; livestock?:Livestock; harvest?:Harvest};
/** 巣。子を産んだ親が作り、家族が眠る。使われないと朽ちて消える。level 2 は道具を使う種族が建てた住居。 */
export type Nest = Point & {id:number; species:number; strength:number; built:number; level?:number; progress?:number;
  /** 資材を払い終えた家の段階（2：家、3：大きな家）。 */
  paid?:number; vacantAt?:number; lastOccupied?:number; scarcity?:number; provisions?:number};
/** 集落。同じ種族の住居が近くに3軒以上集まると生まれる。 */
export type Settlement = Point & {id:number; species:number; founded:number; abandoned?:number;
  /** 蓄え（0〜1）。周りの実りから少しずつたまり、空腹の住人が食べ、訪問で贈られ、略奪で奪われる。 */
  store?:number;
  /** 文化（段階9）：飾りの色（0〜1の色相）と風習。 */
  motif?:number; custom?:Custom;
  /** ほかの集落との関係（−1〜1、キーは集落ID）。交易で深まり、略奪で悪くなる。 */
  ties?:Record<string,number>;
  /** 祭りが終わる時刻。 */
  festival?:number; trades?:number;
  /** 最後に訪問者を送り出した時刻。 */
  sent?:number;
  /** 群れのリーダー（個体のID、段階12）と、出している指示。 */
  leader?:number; order?:Order; orderAt?:number;
  /** 前に出した指示の種類（同じ指示ばかり続けないように）。 */
  lastOrder?:OrderKind;
  /** 集落を囲む柵のできぐあい（0〜1）。1になると、ほかの種族の動物は中へ入れない。 */
  fence?:number;
  husbandryAt?:number;
  wildlifeChecked?:number;
  produce?:Partial<Record<Harvest,number>>;

  /** 畑（文明人から）：場所、耕したぐあい（0〜1）、作物の育ちぐあい（0は何も植えていない、1で収穫できる）、収穫の回数。 */
  field?:Point&{till:number; crop:number; harvests?:number};
  /** 城（侍から）：場所と、できぐあい（0〜1）。 */
  castle?:Point&{progress:number; paid?:number};
  /** 資材の蓄え（段階13）：木・石・藁。家・大きな家・柵・城を作るときに使う。 */
  stock?:Partial<Record<Material,number>>;
  /** 柵の資材を払い終えたか。 */
  fencePaid?:boolean};
/** リーダーの指示：狩り・家作り・釣り・柵作り・大きな家。 */
export type OrderKind='hunt'|'build'|'fish'|'fence'|'house'|'farm'|'castle'|'collect';
export const orderNames:Record<OrderKind,string>={hunt:'狩り',build:'家作り',fish:'釣り',fence:'柵作り',house:'大きな家作り',farm:'畑仕事',castle:'城作り',collect:'資材集め'};
/** 資材（段階13）。 */
export type Material='wood'|'stone'|'straw';
export const materialNames:Record<Material,string>={wood:'木',stone:'石',straw:'藁'};
type Cost=Partial<Record<Material,number>>;
/** 作るのに要る資材。城は3回に分けて払う（1回分）。 */
export const COSTS:Record<'house'|'big'|'fence'|'castle',Cost>={house:{wood:2,straw:2},big:{wood:3,stone:2},fence:{wood:4},castle:{wood:2,stone:4}};
export type Order={kind:OrderKind; until:number; target?:number; spot?:Point; party?:number[]; launched?:boolean};
/** 柵の半径（m）。 */
// 段階13：家や城を人が入れる大きさ（背丈1.5〜1.7mの人類に合わせた大きさ）にしたため、集落の広さもそれに合わせて広げた。
export const FENCE_RADIUS=17;
/** 集落の家として数える範囲（m）。 */
export const TOWN_RADIUS=18;
/** 家どうしの間隔（m）。人が入れる大きさの家が重ならないように。 */
export const HOUSE_GAP=7.5;
/** 新しい集落は、ほかの集落からこれだけ離れた場所にだけ生まれる（m）。 */
export const TOWN_GAP=40;
/** 集落どうしがこれより近いと、境で争いが起きる（m）。 */
export const CLASH_DISTANCE=46;
/** 畑の半分の幅（m）と、城の土台の半径（m）。 */
export const FIELD_HALF=2.6, CASTLE_RADIUS=5;
/** 集落の風習：踊り（火の周りを回る）、歌（火を囲んで揺れる）、石の輪、旗。 */
export const CUSTOMS=['dance','song','stones','banners'] as const;
export type Custom=typeof CUSTOMS[number];
export const customNames:Record<Custom,string>={dance:'踊り',song:'歌',stones:'石の輪',banners:'旗'};
/** 2つの集落の関係。 */
export const tie=(a:Settlement,b:Settlement)=>a.ties?.[b.id]??0;
export const MAX_SETTLEMENTS=8;
export const MAX_NESTS=24;
/** 洞穴（段階10）。力の強い4本以上の脚の個体や道具を使う種族が、丘の斜面に掘る。yaw は入口の向き。 */
export type Cave = Point & {id:number; species:number; progress:number; strength:number; yaw:number};
export const MAX_CAVES=10;
export type History = {births:number; deaths:number; generation:number; log:LifeEvent[]};
export type State = { creatures:Creature[]; food:Food[]; elapsed:number; nextId:number; history:History; species:Species[]; nests:Nest[]; nextNest:number; settlements?:Settlement[];
  /** 木（段階6）。旧データにはなく、読み込み時に地形の木から作る。 */
  trees?:Tree[]; nextTree?:number;
  /** 水辺の魚の群れ（段階13）：場所と、とれる魚の多さ（0〜1、少しずつ増える）。釣りの獲物になる。 */
  fish?:(Point&{amount:number})[];
  /** 進行中の災害。 */
  disaster?:Disaster|null;
  /** 卵（段階7）。 */
  eggs?:Egg[];
  /** 開拓で広がった土地（m、段階10）と、混み合いが続いた時間。 */
  frontier?:number; crowded?:number;
  /** 開拓地の張り出し（v0.17）。エサを求めて切り開かれた方角に、島がいびつに広がる。 */
  lobes?:Lobe[];
  /** 方角ごとの開拓の圧力（24方位）。島の縁で空腹の個体が多い方角ほど高まる。 */
  claims?:number[];
  /** 土地が最後に広がった時刻と、広がった回数（描画の作り直しの合図）。 */
  lastClaim?:number; landGrowth?:number;
  /** 歩ける陸地の面積（m²）。住める数の上限に使う。 */
  landArea?:number;
  /** マスターモード専用の設定（P13）。通常モードでは使わない。scale はフィールドの面積の倍率。 */
  /** 生態系タイル（大規模世界育成計画 Phase 2）：マスターモードのフィールドの一区画。島の生態系では省略。 */
  tile?:{ix:number; iz:number};
  master?:{scale:number; regions?:RegionState; history?:HistoryPoint[]; branch?:{from:string; at:number};
    /** フィールドを自動で広げるか（生き物が縁まで広がると広がる）。省略時は自動。 */
    auto?:boolean; planet?:PlanetSave};
  /** 洞穴（段階10）。 */
  caves?:Cave[]; nextCave?:number; speciesArchive?:SpeciesRecord[]; landMarks?:TerrainMark[]; packedSnow?:number; rainRunoff?:number;
  /** 家系の記録（PROJECT LIVING WORLD Phase 5）：個体ID→親・誕生・死亡・人生の出来事。亡くなったあとも残る。 */
  lineage?:Lineage;
  /** お気に入り（Phase 9）：観察者が印をつけた個体のIDと、その呼び名。家系の記録は優先して残す。 */
  favorites?:{id:number; name?:string}[];
  /** 土の栄養と獣道（Phase 6・7）と、分解されていく亡きがら。 */
  traces?:Traces; carcasses?:Carcass[];
  /** 世界の歴史（Phase 9）：重要な出来事の年表。 */
  chronicle?:LifeEvent[] };
export const limit=(n:number)=>Math.max(0,Math.min(1,n));
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);

/** 小さな島でも住める数の下限。通常は食料から求める収容力がこれより先に効く。 */
export const MAX_POPULATION=40;
/** 端末負荷のための絶対上限（v0.17）。 */
export const POPULATION_CAP=120;
/** 陸地1体あたりの面積（m²）。72mの島で約90体、開拓で広がるほど増える。 */
export const AREA_PER_CREATURE=40;
/** 住める数の上限。陸地の広さに比例し（40〜120体）、古い開拓（一様に広がった分）は2mごとに4体。 */
export const populationLimit=(state:State)=>Math.min(POPULATION_CAP,Math.max(MAX_POPULATION+Math.round((state.frontier??0)*2),Math.round((state.landArea??0)/AREA_PER_CREATURE)));
const LOG_LIMIT=40;
/** 開拓の圧力を数える方位の数。 */
const CLAIM_BINS=24;
/** 土地が広がるのに必要な圧力（空腹の個体が縁にいた秒数の重みつき合計）と、広がる間隔（秒）。 */
const CLAIM_NEED=150, CLAIM_GAP=180;
/** 寿命遺伝子からシミュレーション秒の寿命を求める。進化速度100%で約5〜22分（初期個体は7.5〜17.5分）。 */
// 寿命（秒）。大人になるまでの時間（寿命の11%）は、以前（寿命×5秒の22%）と同じ長さのまま、大人として暮らす時間を延ばした。
export const lifeOf=(g:Genome)=>g.lifespan*10;
export const MATURITY=.11, ELDER=.8;
/** 体の大きさの成長率（0.45〜1）。描画と移動速度に使う。 */
export function growth(c:Pick<Creature,'age'|'genes'>){
  const t=Math.min(1,c.age/(lifeOf(c.genes)*MATURITY));
  return .45+.55*t*t*(3-2*t);
}
export const isAdult=(c:Creature)=>c.age>=lifeOf(c.genes)*MATURITY;
/** 食料と水域から求める環境収容力。 */
export function capacity(state:State, settings:Settings){
  // 水中の藻はヒレを持つ個体だけが食べられるため、その割合だけ収容力に数える。
  const swimmers=state.creatures.filter(c=>c.genes.fins).length/Math.max(1,state.creatures.length);
  const food=state.food.reduce((s,f)=>s+f.amount*(f.water?swimmers:1),0);
  // 人の住む集落は、住居と農耕で住める数を増やす。
  const towns=(state.settlements??[]).filter(t=>t.abandoned===undefined).length;
  return Math.max(18,Math.min(populationLimit(state),Math.round(8+food*.18+settings.water*.04+towns*3)));
}
/** 体温調節の負担（0〜1）。耐寒・耐熱・体毛の遺伝子で軽くなる。 */
export function climateStress(g:Genome, temperature:number){
  const cold=Math.max(0,(12-temperature)/40)*(1-Math.min(1,g.cold*.75+g.fur*.35));
  const heat=Math.max(0,(temperature-28)/26)*(1-Math.min(1,g.heat*.85+(1-g.fur)*.15));
  return Math.min(1,cold+heat);
}

/** A finned body trades terrestrial efficiency for propulsion and foraging in water. */
export function habitatEfficiency(g:Genome, water:boolean){
  if(!g.fins)return 1;
  return water?.78+g.aquatic*.67:1-g.aquatic*.32;
}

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
  // 世界の始まりの種族（段階11）：環境に合う図鑑の型を7つ選び、それぞれ2体ずつ。
  const forms=saved?[]:foundingForms(settings.biome,rng,7);
  if(!saved)for(let id=0;id<14;id++){
    const form=forms[Math.floor(id/2)%Math.max(1,forms.length)];
    const genes:Genome={head:rng(),body:rng(),size:.55+rng()*.45,eyes:rng()>.83?4:2,eyeSize:rng(),
      legs:rng()>.75?6:4,legLength:rng(),arms:false,wings:0,fins:false,tail:.4+rng()*.6,horns:rng(),ears:rng(),
      fur:rng(),scales:rng(),shell:rng(),hue:id%5===0?.045+rng()*.035:.18+rng()*.29,pattern:rng(),glow:rng(),
      speed:.8+rng()*.7,strength:rng(),cold:rng(),heat:rng(),aquatic:rng(),
      diet:id%5===0?'meat':id%4===0?'mixed':'plant',metabolism:.75+rng()*.65,intelligence:rng(),
      curiosity:rng(),aggression:id%5===0?.6+rng()*.4:rng()*.25,social:rng(),fertility:rng(),lifespan:90+rng()*120,immunity:rng()};
    if(form){
      applyForm(genes,form,.75);
      genes.aggression=form.diet==='meat'?Math.max(genes.aggression,.6):Math.min(genes.aggression,.4);
      genes.hue=rng();
    }
    // 初期個体は若い成体から始め、観察を始めて間もなく世代交代が見えるようにする。
    const age=lifeOf(genes)*(.12+rng()*.08);
    founders.push({...place((x,z)=>(waterOnly(genes)?land.swimmable(x,z):land.walkable(x,z,bodyRadius(genes)))&&founders.every(c=>Math.hypot(x-c.x,z-c.z)>1.2)),id,genes,hunger:.28+rng()*.47,thirst:rng()*.53,fatigue:rng()*.63,
      age,health:1,stress:0,alert:0,loneliness:0,temperature:settings.temperature,fertility:0,
      action:'explore',angle:rng()*6.28,moving:false,memory:{},nocturnal:id%4===0,target:place(),rethink:0,
      generation:1,parents:[],offspring:0,cooldown:8+rng()*22,species:-1});
  }
  // 段階11より前の個体と卵は、これまでの見た目に対応する図鑑の型を持たせ、種族の体の基本形も書き直す。
  if(saved){
    // 道具・武器・火を身につけていた種族は、その段階の人間への系統（類人猿・原人・初期人類）として続ける。
    const reached=(id:number)=>{const sp=saved.species.find(x=>x.id===id);return sp?.cooking!==undefined?4:sp?.weapons!==undefined?3:sp?.tools!==undefined?2:0;};
    const legacy=(g:Genome,species:number)=>{if(g.form===undefined)applyForm(g,legacyForm(g,reached(species)),0);};
    for(const c of saved.creatures)legacy(c.genes,c.species);
    for(const e of saved.eggs??[])legacy(e.genes,e.species);
    for(const sp of saved.species){
      const member=saved.creatures.find(c=>c.species===sp.id)??saved.eggs?.find(e=>e.species===sp.id);
      if(member&&!/-f\d+/.test(sp.key))sp.key=speciesKey(member.genes);
    }
  }
  const species:Species[]=[];
  for(const c of founders){
    const key=speciesKey(c.genes);
    let s=species.find(x=>x.key===key);
    if(!s){s={id:species.length,key,name:speciesName(species.length,seed),born:0,ancestor:null,peak:0};species.push(s);}
    c.species=s.id;s.peak++;
  }
  const state:State=saved??{elapsed:0,food,creatures:founders,nextId:founders.length,
    history:{births:0,deaths:0,generation:1,log:[]},species,nests:[],nextNest:0};
  const archive=state.speciesArchive??=[];
  for(const sp of state.species){
    const sample=state.creatures.find(c=>c.species===sp.id)??state.eggs?.find(e=>e.species===sp.id);
    rememberSpecies(archive,sp,sample?.genes);
  }
  function addSpecies(sp:Species, genes:Genome){
    state.species.push(sp);
    rememberSpecies(archive,sp,genes);
  }
  // 植物の上限。地形の草花と食料資源の設定から決め、種による広がりはここまで。
  // 開拓した土地（段階10）：保存された広さに地形を合わせる（同じ地形オブジェクトを描画と共有するため、その場で書き換える）。
  // マスターモードは開拓が速く、遠くまで広がる（通常モードの設定は変えない）。
  const masterWorld=state.master!==undefined, reachCap=masterWorld?MASTER_REACH:MAX_REACH;
  const claimNeed=masterWorld?40:CLAIM_NEED, claimGap=masterWorld?30:CLAIM_GAP;
  if(!validLobes(state.lobes,reachCap))state.lobes=undefined;
  if(state.master!==undefined&&!(state.master&&Number.isFinite(state.master.scale)&&state.master.scale>=1&&state.master.scale<=1000))state.master=undefined;
  if((state.frontier??0)!==land.ring-land.base||lobeKey(state.lobes)!==lobeKey(land.lobes))
    Object.assign(land,terrain(seed,settings,state.frontier??0,state.landMarks,state.lobes,reachCap));
  state.landArea=land.landArea();
  if(!Array.isArray(state.claims)||state.claims.length!==CLAIM_BINS||!state.claims.every(Number.isFinite))state.claims=new Array(CLAIM_BINS).fill(0);
  const grassland=land.features.filter(f=>(f.type==='flower'||f.type==='grass')&&land.walkable(f.x,f.z)).length;
  /** 開拓した土地の分だけ、植物の上限を増やす（元の島の草花の密度で）。 */
  const newGround=()=>Math.round(grassland/(Math.PI*land.base**2)*land.outerArea*settings.food/100*1.4);
  // 広い島ほど植物の上限も大きい（半径17mの島で320本、面積に比例して最大640本）。
  const roomy=()=>Math.round(320*Math.min(3,Math.max(1,(land.base/17)**2)));
  let plantCap=Math.min(roomy(),Math.round(grassland*settings.food/100*1.4)+10)+Math.min(Math.max(0,MAX_PLANTS-roomy()),newGround());
  state.settlements??=[];
  state.caves??=[];
  state.eggs??=[];
  // 段階7より前の個体には免疫の遺伝子がないため、中央の値で補う。
  for(const c of state.creatures)c.genes.immunity??=.5;
  // 新しい記録（Phase 4・5）が壊れていても、保存データ全体は捨てず、その記録だけ作り直す。
  if(!validLineage(state.lineage))state.lineage={};
  state.traces=validTraces(state.traces)?fitTraces(state.traces,land.half):makeTraces(land.half);
  state.carcasses=(state.carcasses??[]).filter(k=>Number.isFinite(k.x)&&Number.isFinite(k.amount));
  for(const c of state.creatures)if(!validBonds(c.bonds))c.bonds=undefined;
  for(const e of state.eggs)e.genes.immunity??=.5;
  const towns=state.settlements;
  const chance=mutationChance(settings.mutation);
  const speciesOf=(c:Creature)=>state.species.find(s=>s.id===c.species);
  /** 道具を使えるか：腕があり、知能が一定以上で、その種族が道具の使い方を知っている。 */
  const usesTools=(c:Creature)=>c.genes.arms&&c.genes.intelligence>.4&&speciesOf(c)?.tools!==undefined&&canUse(c.genes,'tools');
  const homeTown=(c:Creature)=>nearest(c,towns.filter(t=>t.species===c.species&&t.abandoned===undefined&&distance(t,c)<TOWN_RADIUS+9));
  // 城（侍から）：土台ができると、その場所は通れない。地形の「通れるか」の判定に城を加える（開拓で地形を作り直したら、また加える）。
  let castleSpots:Point[]=[];
  const refreshCastles=()=>{castleSpots=towns.filter(t=>t.abandoned===undefined&&(t.castle?.progress??0)>=.3).map(t=>t.castle!);};
  function guardLand(){
    const base=land.walkable as ((x:number,z:number,r?:number)=>boolean)&{castle?:boolean};
    if(base.castle)return;
    const walk=((x:number,z:number,r=.38)=>base(x,z,r)&&castleSpots.every(k=>Math.hypot(x-k.x,z-k.z)>CASTLE_RADIUS+r)) as typeof base;
    walk.castle=true;land.walkable=walk;
  }
  refreshCastles();guardLand();
  function setTie(a:Settlement,b:Settlement,value:number){
    const v=Math.max(-1,Math.min(1,value));
    (a.ties??={})[b.id]=v;(b.ties??={})[a.id]=v;
  }
  /** 集落の文化：同じ種族の集落があればそれを受け継ぎ（飾りの色は少し変わる）、なければ新しく生まれる。 */
  function foundCulture(town:Settlement){
    const kin=[...towns].reverse().find(t=>t!==town&&t.species===town.species&&t.custom);
    town.motif=kin?((kin.motif??0)+(rng()-.5)*.12+1)%1:rng();
    town.custom=kin?.custom??CUSTOMS[Math.floor(rng()*CUSTOMS.length)];
    town.store=.2;
  }
  const nature=makeNature(land,settings,state,rng,e=>record(e));
  // 魚の群れ：岸に近い水の中に置く（生き物の乱数とは別の乱数で決め、ほかの出来事の流れを変えない）。
  if(!state.fish){
    const pick=random(seed+7717), schools:(Point&{amount:number})[]=[];
    for(let i=0;i<400&&schools.length<8;i++){
      const a=pick()*Math.PI*2, r=Math.sqrt(pick())*(land.half-1), x=Math.cos(a)*r, z=Math.sin(a)*r;
      const nearShore=[[1.6,0],[-1.6,0],[0,1.6],[0,-1.6]].some(([dx,dz])=>land.walkable(x+dx,z+dz,.3));
      if(land.swimmable(x,z)&&nearShore&&schools.every(o=>Math.hypot(o.x-x,o.z-z)>5))schools.push({x,z,amount:1});
    }
    state.fish=schools;
  }
  // 経路探索のマス目。陸だけを通る体と、水中も泳げる体の2種類。木が変わったら作り直す。
  let waterGrid:{version:number;grid:Grid}|undefined;
  let grids:{byRadius:Map<string,Grid>;version:number}|undefined;
  function grid(g:Genome){
    if(waterOnly(g)){
      if(!waterGrid||waterGrid.version!==land.half)waterGrid={version:land.half,grid:makeGrid(land.half,(x,z)=>land.swimmable(x,z))};
      return waterGrid.grid;
    }
    // 体の大きな動物は狭いすき間を通れないため、体の大きさに合わせたマス目を使う。
    const radius=bodyRadius(g)<=.45?.4:bodyRadius(g)<=.62?.6:.8;
    const version=nature.version()+land.half*1000+castleSpots.length*100000;
    if(!grids||grids.version!==version)grids={version,byRadius:new Map()};
    const key=`${g.fins?'swim':'land'}${radius}`;
    let made=grids.byRadius.get(key);
    if(!made){
      made=g.fins?makeGrid(land.half,(x,z)=>land.walkable(x,z,radius)||land.swimmable(x,z)):makeGrid(land.half,(x,z)=>land.walkable(x,z,radius));
      grids.byRadius.set(key,made);
    }
    return made;
  }
  const standingTrees=()=>(state.trees??[]).filter(t=>t.dead===undefined&&t.growth>=TREE_SOLID);
  /** 木から降りる：木の根元のまわりで通れる場所へ。見つからなければ木の上に残る。 */
  function descend(c:Creature,tree?:Point){
    const at=tree??c, base=.45+bodyRadius(c.genes)+.12;
    // 木の根元が混み合っていれば、少しずつ遠くへ降りる場所を探す（木の上から降りられず飢えないように）。
    for(let i=0;i<36;i++){
      const r=base+Math.floor(i/12)*.7, a=i/12*Math.PI*2+rng()*.3, x=at.x+Math.cos(a)*r, z=at.z+Math.sin(a)*r;
      if(land.walkable(x,z,bodyRadius(c.genes))&&(i>=24||!foreignFence(c,x,z))&&state.creatures.every(p=>p===c||p.flying||p.perch!==undefined||Math.hypot(p.x-x,p.z-z)>(bodyRadius(c.genes)+bodyRadius(p.genes)))){
        c.x=x;c.z=z;c.perch=undefined;c.action='walk';c.target={x,z};c.rethink=0;return true;
      }
    }
    return false;
  }
  const aging=settings.evolution/100;
  function record(event:LifeEvent){
    state.history.log.push(event);
    // 家系の記録（Phase 5）：死亡と、リーダーになった出来事を人生に残す。
    if(event.type==='death')recordDeath(state.lineage??={},event.id,event.t,event.cause??'age');
    if(event.type==='leader')moment(state.lineage??={},event.id,{t:event.t,kind:'leader'});
    // 世界の歴史（Phase 9）：重要な出来事は年表に残す。
    chronicle(state,event);
    if(state.history.log.length>LOG_LIMIT)state.history.log.splice(0,state.history.log.length-LOG_LIMIT);
  }
  const avoid=(c:Creature)=>c.memory.avoid??[];
  /** 通れる場所か。ヒレを持つ個体は水中も泳いで通れる。 */
  // 魚のように脚のない水の生き物は水の中だけ、ヒレと脚のある生き物は水と陸の両方を動ける。
  const passable=(g:Genome,x:number,z:number)=>waterOnly(g)?land.swimmable(x,z):land.walkable(x,z,bodyRadius(g))||(g.fins&&land.swimmable(x,z));
  const inWater=(p:Point)=>land.height(p.x,p.z)<-.14;
  function nearest<T extends Point>(from:Point, choices:T[]):T|undefined{
    let best:T|undefined, range=Infinity;
    for(const choice of choices){const d=distance(from,choice);if(d<range){range=d;best=choice;}}
    return best;
  }
  /** 繁殖相手として成立するか。食性が同じで、遺伝的に離れすぎていない成体同士。 */
  function compatible(a:Creature,b:Creature){
    // 同じ種族どうし、または遺伝的にごく近い（分岐して間もない・体型が変わっただけの）個体どうしだけが交配できる。
    return a!==b&&isAdult(b)&&b.cooldown<=0&&a.pen===b.pen&&(a.pen===undefined||a.id%2!==b.id%2)&&b.health>.45&&b.hunger<.75&&!(b.sick&&b.sick>.5)&&
      b.genes.diet===a.genes.diet&&geneticDistance(a.genes,b.genes)<(a.species===b.species?.45:.3);
  }
  /** 子の種族を決める。親と同じ体の基本形なら親の種族、新しい体型なら新しい種族の誕生として記録する。 */
  function assignSpecies(child:{id:number;genes:Genome;generation:number;species:number},a:Creature,b:Creature){
    const key=speciesKey(child.genes);
    const parent=[a,b].map(p=>state.species.find(s=>s.id===p.species)).find(s=>s&&s.key===key&&s.extinct===undefined);
    const living=parent??state.species.find(s=>s.key===key&&s.extinct===undefined);
    if(living){child.species=living.id;return;}
    const id=nextSpeciesId(archive);
    // 新しい種族は、親の種族が身につけた知恵（道具・武器・火で焼くこと）を受け継ぐ。
        // 人間への系統の型では、原人より先は道具と武器を、初期人類より先は火で焼くことも最初から知っている。
        const parentKind=speciesOf(a), stage=archetype(child.genes.form)?.primate??0;
        addSpecies({id,key,name:speciesName(id,seed),born:state.elapsed,ancestor:a.species,peak:1,
          tools:parentKind?.tools??(stage>=3?state.elapsed:undefined),weapons:parentKind?.weapons??(stage>=3?state.elapsed:undefined),
          cooking:parentKind?.cooking??(stage>=4?state.elapsed:undefined)},child.genes);
    child.species=id;
    record({t:state.elapsed,type:'species',id:child.id,generation:child.generation,species:id});
    // 記録は直近の40種族まで（絶滅した古い種族から消す）。
    while(state.species.length>40){const old=state.species.findIndex(s=>s.extinct!==undefined);if(old<0)break;state.species.splice(old,1);}
  }
  function occupy(nest:Nest, c:Creature){
    const former=nest.species;
    claimNest(nest,c.species,state.elapsed);
    record({t:state.elapsed,type:'nestReuse',id:nest.id,generation:c.generation,species:c.species,other:former});
  }
  const wildNest=(n:Nest)=>(n.level??1)<2;
  const availableNest=(n:Nest,c:Creature)=>n.vacantAt!==undefined&&
    (n.species!==c.species||state.elapsed-n.vacantAt>90);
  const localFood=(point:Point, consumer:Pick<Genome,'diet'|'fins'>)=>{
    if(consumer.diet==='meat')return state.creatures.filter(c=>c.health>0&&c.genes.diet!=='meat'&&
      (!inWater(c)||consumer.fins)&&distance(point,c)<7).length*.65;
    let food=0;
    for(const f of state.food)if(f.amount>.13&&(!f.water||consumer.fins)&&distance(point,f)<6.5)food+=f.amount;
    return food;
  };
  const hasEggs=(nest:Nest)=>state.eggs!.some(e=>e.species===nest.species&&distance(e,nest)<2.6);
  let nestClock=0;
  function observeTerritories(dt:number){
    nestClock+=dt;
    if(nestClock<8)return;
    for(const n of state.nests){
      if(!wildNest(n)||n.vacantAt!==undefined||hasEggs(n))continue;
      const local=state.creatures.find(c=>c.species===n.species&&c.health>0&&distance(c,n)<8);
      if(local){
        n.lastOccupied=state.elapsed;
        n.scarcity=localFood(n,local.genes)<1.2?(n.scarcity??0)+nestClock:0;
      }else{
        n.lastOccupied??=state.elapsed;
        if(state.elapsed-n.lastOccupied>=NEST_EMPTY_SECONDS)vacateNest(n,state.elapsed);
      }
    }
    nestClock=0;
  }
  function relocationSite(c:Creature, old:Nest){
    let best:Point|undefined, bestScore=0;
    for(const point of [c.memory.food,...state.nests.filter(n=>n.vacantAt!==undefined)]){
      if(!point||distance(old,point)<7||distance(c,point)>19||!land.walkable(point.x,point.z,.5))continue;
      const food=localFood(point,c.genes);
      if(food<2.25||state.nests.some(n=>n.vacantAt===undefined&&n.species!==c.species&&distance(n,point)<3))continue;
      const score=food-distance(c,point)*.18;
      if(score>bestScore){bestScore=score;best=point;}
    }
    if(best)return best;
    // Nearby ripe plants offer candidate locations when an animal has no useful food memory.
    for(const f of state.food){
      if(f.water||f.amount<.5||distance(old,f)<7||distance(c,f)>16||!land.walkable(f.x,f.z,.5))continue;
      const score=f.amount/(1+distance(c,f)*.11);
      if(score>bestScore){bestScore=score;best=f;}
    }
    return best&&localFood(best,c.genes)>=2.25?best:undefined;
  }
  function settleNewNest(c:Creature){
    const old=state.nests.find(n=>n.id===c.movingNest);
    if(!old||old.vacantAt!==undefined||!wildNest(old)||hasEggs(old)||distance(old,c)<6)return;
    const near=state.nests.find(n=>distance(n,c)<2);
    if(near?.vacantAt!==undefined)occupy(near,c);
    else if(!near){
      if(state.nests.length>=MAX_NESTS||!land.walkable(c.x,c.z,.5))return;
      state.nests.push({x:c.x,z:c.z,id:state.nextNest++,species:c.species,strength:1,built:state.elapsed});
    }else if(near.species!==c.species)return;
    vacateNest(old,state.elapsed);
    c.memory.bed={x:c.x,z:c.z};
    record({t:state.elapsed,type:'relocation',id:c.id,generation:c.generation,species:c.species});
  }
  const closeFamily=(a:Creature,b:Creature)=>a.parents.includes(b.id)||b.parents.includes(a.id)||
    a.parents.some(parent=>b.parents.includes(parent));
  function contestRival(c:Creature, meal:Food|undefined, home:Nest|undefined){
    if(!isAdult(c)||c.health<.40||c.thirst>.75||c.flying||c.perch!==undefined||
      c.genes.aggression<.42||(c.contestUntil??0)>state.elapsed)return undefined;
    return nearest(c,state.creatures.filter(other=>other!==c&&isAdult(other)&&other.health>0&&
      other.perch===undefined&&!other.flying&&distance(c,other)<3.4&&!closeFamily(c,other)&&
      (Boolean(home&&distance(c,home)<3.8&&distance(other,home)<3.0&&other.species!==c.species)||
      Boolean(meal&&meal.amount<.65&&c.hunger>.35&&other.action==='eat'&&other.hunger>.32&&
        distance(c,meal)<2.6&&distance(other.target,meal)<.9))));
  }
  function resolveContest(c:Creature, rival:Creature, dt:number){
    if((c.contestUntil??0)>state.elapsed||!isAdult(rival))return;
    // にらみ合い（Phase 4）：争いの最初の約2.5秒は威嚇だけ。明らかに弱い側（体格・力・気の強さで比べる）は、ここで退く。
    touchBond(c,rival.id,{hostility:dt*.05},state.elapsed);touchBond(rival,c.id,{hostility:dt*.05,fear:dt*.02},state.elapsed);
    if(c.since!==undefined&&state.elapsed-c.since<2.5){
      rival.stress=limit(rival.stress+dt*.12);
      const might=(x:Creature)=>bodySize(x.genes)*(.5+x.genes.strength)*(.6+x.genes.aggression*.6)*x.health;
      if(might(rival)<might(c)*.7&&pushAway(rival,c)){c.contestUntil=state.elapsed+50;c.rethink=0;learnTemper(c,{bold:.01});}
      return;
    }
    // A wary or exhausted animal yields before contact when it has space to escape.
    if(rival.genes.aggression<.32&&rival.health>.18&&pushAway(rival,c)){
      c.contestUntil=state.elapsed+50;c.rethink=0;
      return;
    }
    const wasFighting=(rival.contestUntil??0)>state.elapsed;
    if(!wasFighting)record({t:state.elapsed,type:'contest',id:c.id,generation:c.generation,species:c.species,other:rival.species});
    rival.contestUntil=state.elapsed+35;
    for(const [loser,winner] of [[rival,c],[c,rival]]){
      loser.health=limit(loser.health-dt*contestDamage(winner,loser)*(loser===c?.55:1));
      loser.stress=limit(loser.stress+dt*.22);
      // 性格は経験で少し変わる（Phase 2）：争いで押された側は慎重に、押した側は少し大胆になる。
      learnTemper(loser,{bold:-dt*.004});learnTemper(winner,{bold:dt*.002});
      if(loser.health<=0)record({t:state.elapsed,type:'death',id:loser.id,generation:loser.generation,cause:'territory',species:loser.species});
    }
    const yielded=(rival.health>0&&rival.health<=.38&&pushAway(rival,c))||
      (c.health>0&&c.health<=.42&&pushAway(c,rival));
    if(c.health<=0||rival.health<=0||yielded){
      c.contestUntil=state.elapsed+50;
      c.rethink=0;
    }
  }
  function pushAway(c:Creature, threat:Creature){
    const angle=Math.atan2(c.z-threat.z,c.x-threat.x);
    for(const offset of [0,.55,-.55,1.05,-1.05]){
      const turn=angle+offset;
      const x=Math.cos(turn), z=Math.sin(turn);
      const open=(step:number)=>passable(c.genes,c.x+x*step,c.z+z*step);
      if(!open(.65)||!open(1.25)||!open(2.1))continue;
      c.memory.danger={x:threat.x,z:threat.z};
      rememberSite(c.memory,'riskSites',c,.8,state.elapsed);
      c.stress=Math.max(c.stress,.55);
      c.target={x:c.x+x*2.1,z:c.z+z*2.1};
      c.action='flee';c.peer=undefined;c.rethink=2;c.path=undefined;
      return true;
    }
    return false;
  }
  /** 出産した親が巣を作る。近くに同じ種族の巣があればそれを使う。 */
  function nestFor(parent:Creature){
    const near=state.nests.find(n=>n.vacantAt===undefined&&n.species===parent.species&&distance(n,parent)<4);
    if(near){near.strength=1;return near;}
    const empty=state.nests.find(n=>availableNest(n,parent)&&distance(n,parent)<3);
    if(empty){occupy(empty,parent);return empty;}
    if(state.nests.length>=MAX_NESTS||!land.walkable(parent.x,parent.z))return undefined;
    let at:Point={x:parent.x,z:parent.z};
    // 道具を使う種族は、仲間の住居の近くに新しい巣を作る（家が寄り集まり、集落になりやすい）。
    if(speciesOf(parent)?.tools!==undefined){
      const home=nearest(parent,state.nests.filter(n=>n.species===parent.species&&(n.level??1)>=2&&distance(n,parent)<14));
      if(home)for(let i=0;i<12;i++){
        const t=rng()*Math.PI*2, r=2.5+rng()*2.5, x=home.x+Math.cos(t)*r, z=home.z+Math.sin(t)*r;
        if(land.walkable(x,z,.5)&&state.nests.every(n=>Math.hypot(n.x-x,n.z-z)>1.6)){at={x,z};break;}
      }
    }
    const nest:Nest={...at,id:state.nextNest++,species:parent.species,strength:1,built:state.elapsed};
    state.nests.push(nest);
    return nest;
  }
  const breedingFailures={limit:0,food:0,prey:0,chance:0,nest:0};
  function birth(a:Creature,b:Creature,born:Creature[]){
    let spotsLeft=Infinity;
    if(a.pen!==undefined){
      const kind=livestockKind(a);
      const live=[...state.creatures,...born].filter(c=>c.pen===a.pen&&livestockKind(c)===kind).length;
      const incubating=state.eggs!.filter(e=>e.pen===a.pen&&livestockKind(e)===kind).length;
      spotsLeft=HERD_LIMIT-live-incubating;
      if(spotsLeft<=0){if(state.master)breedingFailures.nest++;return;}
    }
    const eggs=state.eggs!;
    const population=state.creatures.length+born.length+eggs.length;
    if(population>=populationLimit(state)){if(state.master)breedingFailures.limit++;a.cooldown=b.cooldown=30;a.fertility*=.4;return;}
    const demand=[...state.creatures,...born,...eggs].reduce((sum,member)=>sum+foodDemand(member.genes),0);
    const support=capacity(state,settings);
    let room=Math.min(1,1.15-demand/support), preyLimited=false;
    // 肉食は獲物の数が支えられる範囲でしか増えない（捕食者が増えすぎて共倒れになるのを防ぐ）。
    if(a.genes.diet==='meat'){
      const all=[...state.creatures,...born];
      const prey=all.filter(p=>p.genes.diet!=='meat').length, hunters=all.filter(p=>p.genes.diet==='meat').length;
      const preyRoom=1-hunters/(prey*.25+1);
      preyLimited=preyRoom<room;room=Math.min(room,preyRoom);
    }
    // 収容力に近いほど成功しにくい。失敗しても短い待ち時間のあと再び相手を探す。
    // 個体数がごく少ないときは繁殖が成功しやすい（小集団が偶然で絶滅しにくくする）。
    const scarce=population<8?1.5:1;
    // 多様性（段階11）：数の多い種族は収容力に近づくと先に増えにくくなり、少ない種族は残りの余地を使える。
    const own=state.creatures.filter(p=>p.species===a.species).length, share=own/Math.max(1,state.creatures.length);
    const kinds=new Set(state.creatures.map(p=>p.species)).size;
    // 少ない種族の優遇も、島全体の食べる量が収容力を大きく超えているときは使わない（長生きの個体が残る分、増えすぎないように）。
    if(kinds>=3){room-=Math.max(0,share-.3)*1.6;if(own<=4&&demand<support*1.15)room=Math.max(room,.45);}
    if(room<=0||rng()>room*scarce*(.55+(a.genes.fertility+b.genes.fertility)*.22)){
      if(state.master)breedingFailures[room>0?'chance':preyLimited?'prey':'food']++;
      a.cooldown=b.cooldown=25+rng()*20;a.fertility*=.4;return;
    }
    const litter=rng()<(a.genes.fertility+b.genes.fertility)*.18&&room>.35?2:1;
    // 卵で産む系統は、少し多めに産む（卵のうちに失われることがあるため）。
    const laying=oviparous(a.genes)||a.pen!==undefined&&livestockKind(a)==='chicken', clutch=laying?litter+(rng()<.35?1:0):litter;
    for(let n=0;n<Math.min(clutch,spotsLeft);n++){
      if(state.creatures.length+born.length+eggs.length>=populationLimit(state))break;
      const {genes}=inherit(a.genes,b.genes,rng,chance);
      const stockForm=a.pen===undefined?undefined:archetype(a.genes.form);
      if(stockForm)applyForm(genes,stockForm,0);
      if(laying){
        if(eggs.length>=MAX_EGGS){if(state.master)breedingFailures.nest++;break;}
        const nest=nestFor(a), base:Point=nest??a;
        let spot:Point={x:base.x,z:base.z};
        for(let i=0;i<8;i++){const t=rng()*Math.PI*2, r=.15+rng()*.3, x=base.x+Math.cos(t)*r, z=base.z+Math.sin(t)*r;if((waterOnly(genes)?land.swimmable(x,z):land.walkable(x,z,.1))&&!foreignFence(a,x,z)){spot={x,z};break;}}
        // 柵で囲まれたほかの種族の集落の中には卵を産まない（生まれた子が柵の内側に現れないように）。
        if(foreignFence(a,spot.x,spot.z))continue;
        // 水の中だけで暮らす子（親が水辺の生き物で、型が魚へ変わった場合など）の卵は、水の中でしか育たない。
        if(waterOnly(genes)&&!land.swimmable(spot.x,spot.z))continue;
        const generation=Math.max(a.generation,b.generation)+1;
        const egg:Egg={...spot,id:state.nextId++,genes,parents:[a.id,b.id],generation,species:a.species,laid:state.elapsed,
          hatch:state.elapsed+INCUBATION*(.8+rng()*.4)/aging,warmth:1,pen:a.pen,nocturnal:rng()<.5?a.nocturnal:b.nocturnal};
        assignSpecies(egg,a,b);
        if(nest)a.memory.bed={x:nest.x,z:nest.z};
        eggs.push(egg);a.offspring++;b.offspring++;
        continue;
      }
      let spot:Point|undefined;
      for(let i=0;i<24&&!spot;i++){
        const angle=rng()*Math.PI*2, r=.7+rng()*1.3;
        const x=a.x+Math.cos(angle)*r, z=a.z+Math.sin(angle)*r;
        if(passable(genes,x,z)&&!foreignFence(a,x,z)&&[...state.creatures,...born].every(p=>Math.hypot(p.x-x,p.z-z)>(bodyRadius(genes)+bodyRadius(p.genes))))spot={x,z};
      }
      if(!spot)break;
      const generation=Math.max(a.generation,b.generation)+1;
      const child:Creature={...spot,id:state.nextId++,genes,hunger:.2,thirst:.2,fatigue:.3,age:0,health:1,
        stress:0,alert:0,loneliness:0,temperature:a.temperature,fertility:0,action:'sleep',angle:rng()*6.28,
        moving:false,memory:{bed:{...spot},food:a.memory.food},nocturnal:rng()<.5?a.nocturnal:b.nocturnal,
        target:{...spot},rethink:1.5,generation,parents:[a.id,b.id],offspring:0,cooldown:0,species:a.species,pen:a.pen};
      assignSpecies(child,a,b);
      // 家族：夫婦は同じ家に住み、生まれた子もその家の子になる。
      joinFamily(a,b);child.home=a.home??b.home;
      // 人生の記録（Phase 5）：初めてのつがい。
      for(const [x,y] of [[a,b],[b,a]])if(!(state.lineage?.[x.id]?.life??[]).some(m=>m.kind==='mate'&&m.detail===String(y.id)))moment(state.lineage??={},x.id,{t:state.elapsed,kind:'mate',detail:String(y.id)});
      const nest=nestFor(a);
      if(nest){child.memory.bed={x:nest.x,z:nest.z};a.memory.bed={x:nest.x,z:nest.z};}
      born.push(child);
      a.offspring++;b.offspring++;
      state.history.births++;
      record({t:state.elapsed,type:'birth',id:child.id,generation});
      if(generation>state.history.generation){
        state.history.generation=generation;
        record({t:state.elapsed,type:'generation',id:child.id,generation});
      }
    }
    a.hunger=limit(a.hunger+.14);b.hunger=limit(b.hunger+.06);
    a.fertility=b.fertility=0;
    a.cooldown=b.cooldown=45+rng()*35;
  }
  /** 卵を温め、孵す。親や同じ種族の成体がそばにいないと、寒いほど早く冷えて孵らなくなる。 */
  function incubate(dt:number, temperature:number, born:Creature[]){
    const eggs=state.eggs!;
    if(!eggs.length)return;
    const lost=new Set<Egg>();
    for(const e of eggs){
      const keeper=state.creatures.some(c=>(c.species===e.species||e.parents.includes(c.id))&&isAdult(c)&&distance(c,e)<2.5);
      if(keeper)e.warmth=Math.min(1,e.warmth+dt*.02);
      else if(temperature<14)e.warmth-=dt*.004*(14-temperature)/14;
      if(e.warmth<=0||(state.disaster&&nature.inDisaster(e))){lost.add(e);continue;}
      if(state.elapsed<e.hatch)continue;
      const g=e.genes;
      let spot:Point|undefined;
      for(let i=0;i<10&&!spot;i++){
        const t=rng()*Math.PI*2, r=i?.4+rng()*1.2:0, x=e.x+Math.cos(t)*r, z=e.z+Math.sin(t)*r;
        // 柵ができる前に産まれた卵は柵の中でもかえる（その子は外へ出ていく）。それ以外は柵の外を選ぶ。
        if(passable(g,x,z)&&(i>=6||!foreignFence({species:e.species,pen:e.pen} as Creature,x,z))&&[...state.creatures,...born].every(p=>Math.hypot(p.x-x,p.z-z)>(bodyRadius(g)*.45+bodyRadius(p.genes))))spot={x,z};
      }
      if(!spot)continue;
      const child:Creature={...spot,id:e.id,genes:g,hunger:.25,thirst:.2,fatigue:.3,age:0,health:1,stress:0,alert:0,loneliness:0,
        temperature,fertility:0,action:'sleep',angle:rng()*6.28,moving:false,memory:{bed:{x:e.x,z:e.z}},nocturnal:e.nocturnal,
        target:{...spot},rethink:1.5,generation:e.generation,parents:e.parents,offspring:0,cooldown:0,species:e.species,pen:e.pen};
      born.push(child);lost.add(e);
      state.history.births++;
      record({t:state.elapsed,type:'birth',id:child.id,generation:child.generation});
      if(child.generation>state.history.generation){state.history.generation=child.generation;record({t:state.elapsed,type:'generation',id:child.id,generation:child.generation});}
    }
    if(lost.size)state.eggs=eggs.filter(e=>!lost.has(e));
  }
  /** 病気：まれに発生し、近くの個体にうつる。免疫の遺伝子が高いほどかかりにくく、治りやすい。 */
  let outbreakClock=0;
  function disease(dt:number){
    const sick=state.creatures.filter(c=>c.sick);
    for(const c of state.creatures){
      if(c.immune)c.immune=Math.max(0,c.immune-dt)||undefined;
      if(!c.sick)continue;
      const g=c.genes;
      c.sick+=dt*(.004*(1-g.immunity)-.005*(.4+g.immunity));
      if(c.sick<=0){c.sick=undefined;c.immune=1800;}
      else c.sick=Math.min(1,c.sick);
    }
    // 感染：病気の個体の1.4m以内にいる、かかっていない個体に、免疫に応じた確率でうつる。
    for(const s of sick){
      if(!s.sick)continue;
      for(const c of state.creatures){
        if(c===s||c.sick||c.immune||distance(c,s)>1.4)continue;
        if(rng()<dt*.02*s.sick*(1-c.genes.immunity*.8)*(c.species===s.species?1:.3))c.sick=.2;
      }
    }
    // 発生：混み合い、湿った世界ほど起きやすい（約1.5時間に1回が目安）。
    outbreakClock+=dt;
    if(outbreakClock>=1){
      const d=outbreakClock;outbreakClock=0;
      const crowd=state.creatures.length/Math.max(1,capacity(state,settings));
      if(state.creatures.length>=6&&rng()<d/5400*(.5+crowd)*(.6+settings.humidity/120)){
        const candidates=state.creatures.filter(c=>!c.sick&&!c.immune);
        if(candidates.length)candidates[Math.floor(rng()*candidates.length)].sick=.3;
      }
      // 流行の記録：同じ種族で3体以上がかかったら流行、全員が治ったら終息。
      for(const sp of state.species){
        if(sp.extinct!==undefined)continue;
        const n=state.creatures.filter(c=>c.species===sp.id&&c.sick).length;
        if(n>=3&&!sp.epidemic){sp.epidemic=true;record({t:state.elapsed,type:'epidemic',id:-1,generation:state.history.generation,species:sp.id});}
        else if(n===0&&sp.epidemic){sp.epidemic=false;record({t:state.elapsed,type:'epidemicEnd',id:-1,generation:state.history.generation,species:sp.id});}
      }
    }
  }
  /**
   * 遺伝的な種の分岐：同じ種族の中を、遺伝子と住む場所の近さで2つの集団に分け、
   * 集団の平均の遺伝子が十分に離れていれば、少ないほうを新しい種族として独立させる。
   */
  let speciationClock=0;
  /**
   * 新しい生き物の到来（段階11）：島の外から、まだいない型のつがいがときどきやってくる。
   * 種族が少ないほど来やすい（6種族未満で約20分に1回、それ以上で約90分に1回）。
   */
  let waterCount:number|undefined;
  /** 魚が暮らせる水の広さ（1m四方のマスの数のめやす）。 */
  const waterSpots=()=>waterCount??=(()=>{let n=0;for(let x=-land.half;x<=land.half;x+=1)for(let z=-land.half;z<=land.half;z+=1)if(land.swimmable(x,z))n++;return n;})();
  function arrive(dt:number){
    // 生態系タイルには外から新しい種族は来ない（生命は島や隣のタイルから広がる）。
    if(state.tile)return;
    const alive=state.species.filter(s=>s.extinct===undefined).length;
    const lacksFish=!state.creatures.some(c=>waterOnly(c.genes))&&waterSpots()>20;
    if(rng()>=dt/(lacksFish?600:alive<6?1200:5400))return;
    if(state.creatures.length+(state.eggs?.length??0)+2>populationLimit(state))return;
    const template=state.creatures[Math.floor(rng()*state.creatures.length)]?.genes;
    if(!template)return;
    const present=new Set(state.creatures.map(c=>c.genes.form));
    const options=foundingForms(settings.biome,rng,7).filter(f=>!present.has(f.id));
    // 霊長類がいない森の世界には、ときどきサルがやってくる（人間への系統が途絶えたままにならないよう）。
    const monkey=bestiary.find(f=>f.primate===1)!;
    const noPrimates=!state.creatures.some(c=>archetype(c.genes.form)?.primate);
    // 水辺があるのに魚がいない世界には、ときどき魚がやってくる（釣りの獲物がいなくならないよう）。
    const fishForms=bestiary.filter(f=>f.mode==='fish'&&f.legs===0&&!present.has(f.id));
    const noFish=lacksFish;
    const form=noFish&&fishForms.length&&rng()<.6?fishForms[Math.floor(rng()*fishForms.length)]:
      noPrimates&&monkey.homes.includes(settings.biome)&&rng()<.4?monkey:options[Math.floor(rng()*options.length)];
    if(!form)return;
    const make=()=>applyForm({...template,form:undefined,hue:rng(),eyes:rng()>.85?4:2,legLength:rng(),tail:.4+rng()*.6,horns:rng(),ears:rng(),pattern:rng(),
      aggression:form.diet==='meat'?.6+rng()*.3:rng()*.3,fertility:.4+rng()*.4,lifespan:110+rng()*90,intelligence:.3+rng()*.3,size:.55+rng()*.4},form,1);
    const pair=[make(),make()];
    // 島の縁に2体そろって現れる（泳ぐ型は水辺でもよい）。
    const radius=Math.max(...pair.map(bodyRadius));
    const fits=(x:number,z:number)=>waterOnly(pair[0])?land.swimmable(x,z):land.walkable(x,z,radius)||(form.fins&&land.swimmable(x,z));
    // 柵で囲まれた集落の中には現れない。
    const outsideFences=(x:number,z:number)=>towns.every(t=>t.abandoned!==undefined||(t.fence??0)<1||Math.hypot(x-t.x,z-t.z)>FENCE_RADIUS+1);
    const first=place((x,z)=>(waterOnly(pair[0])||Math.hypot(x,z)>land.half*.55)&&fits(x,z)&&outsideFences(x,z));
    if(!outsideFences(first.x,first.z))return;
    if(!fits(first.x,first.z))return;
    const id=nextSpeciesId(archive);
    addSpecies({id,key:speciesKey(pair[0]),name:speciesName(id,seed),born:state.elapsed,ancestor:null,peak:2,arrived:state.elapsed},pair[0]);
    pair.forEach((genes,k)=>{
      const at={x:first.x+(k?.9:0),z:first.z+(k?.4:0)}, spot=fits(at.x,at.z)?at:first;
      state.creatures.push({...spot,id:state.nextId++,genes,hunger:.3,thirst:.3,fatigue:.2,age:lifeOf(genes)*.14,health:1,stress:0,alert:0,loneliness:0,
        temperature:settings.temperature,fertility:0,action:'explore',angle:rng()*6.28,moving:false,memory:{},nocturnal:rng()<.2,target:place(),rethink:0,
        generation:1,parents:[],offspring:0,cooldown:20,species:id});
    });
    record({t:state.elapsed,type:'arrival',id,generation:state.history.generation,species:id});
  }
  function speciate(dt:number){
    speciationClock+=dt;
    if(speciationClock<90)return;
    speciationClock=0;
    for(const sp of state.species.filter(x=>x.extinct===undefined)){
      const members=state.creatures.filter(c=>c.species===sp.id&&isAdult(c));
      if(members.length<8)continue;
      const split=twoGroups(members,land.half);
      if(!split)continue;
      const [big,small]=split;
      const mean=(group:Creature[])=>({...group[0].genes,...averageGenes(group.map(c=>c.genes))} as Genome);
      if(small.length<4||geneticDistance(mean(big),mean(small))<SPECIATION)continue;
      const id=nextSpeciesId(archive);
      // 分かれた種族も、祖先が見つけた道具の使い方を受け継ぐ。
      addSpecies({id,key:sp.key,name:speciesName(id,seed),born:state.elapsed,ancestor:sp.id,peak:small.length,tools:sp.tools},small[0].genes);
      for(const c of small)c.species=id;
      // 幼い個体と卵は、親の多い側の種族に属する。
      for(const c of state.creatures)if(!isAdult(c)&&c.species===sp.id&&small.some(p=>c.parents.includes(p.id)))c.species=id;
      for(const e of state.eggs!)if(e.species===sp.id&&small.some(p=>e.parents.includes(p.id)))e.species=id;
      record({t:state.elapsed,type:'species',id:small[0].id,generation:small[0].generation,species:id});
      break;
    }
  }
  /** 植物の成長・種による広がり・枯死。季節と天候で育ち方が変わる。 */
  const seedBank=land.features.filter(f=>(f.type==='flower'||f.type==='grass')&&land.walkable(f.x,f.z));
  // 水中の藻が育つ場所。地形から決まるため保存しない。
  let shallows:Point[]=[];
  const survey=()=>{shallows=[];for(let x=-land.half;x<land.half;x+=1.1)for(let z=-land.half;z<land.half;z+=1.1)if(land.swimmable(x,z)&&land.height(x,z)>-1.6)shallows.push({x,z});};
  survey();
  // 以前の版で陸に上がっていた魚などは、いちばん近い水の中へ戻す（卵も同じ）。
  for(const c of [...state.creatures,...(state.eggs??[])]){
    if(!waterOnly(c.genes)||land.swimmable(c.x,c.z))continue;
    const water=nearest(c,shallows)??nearest(c,(()=>{const all:Point[]=[];for(let x=-land.half;x<land.half;x+=.8)for(let z=-land.half;z<land.half;z+=.8)if(land.swimmable(x,z))all.push({x,z});return all;})());
    if(water){c.x=water.x;c.z=water.z;if('target' in c)c.target={...water};}
  }
  const algaeCap=Math.min(60,Math.round(shallows.length*.22*(.5+settings.food/200)));
  const spread=(p:Point)=>((p.x*7.3+p.z*3.1)%1+1)%1;
  function plants(dt:number, growth:number, temperature:number, rain:number){
    // 乾燥による枯れは、その世界の平均より大きく暑く、雨のないときだけ。
    const drought=temperature>settings.temperature+8&&rain===0&&settings.humidity<40;
    const seedlings:Food[]=[];
    const landPlants=state.food.filter(f=>!f.water).length, algae=state.food.length-landPlants;
    const lifeOfPlant=(f:Food)=>PLANT_LIFE*(1+spread(f)*.6);
    for(const f of state.food){
      // 年齢のない植物（初期の植物や旧セーブ）は、位置から決まる年齢で始め、いっせいに枯れないようにする。
      f.age=(f.age??spread({x:f.z,z:f.x})*PLANT_LIFE)+dt;
      // 土の栄養が多いほどよく育ち、獣道では育ちにくい（Phase 6・7）。育つ分だけ土の栄養を使う。
      const fertile=f.water?1:growthFactor(state.traces,f), grown=dt*foodRegrowth(f,growth)*fertile;
      f.amount=limit(f.amount+grown-dt*(drought?.002:0));
      if(!f.water&&grown>0&&state.traces)enrich(state.traces,f,-grown*.02);
      // 根が残るため、食べ尽くされても育つ季節なら回復する。育たない季節は枯れたとみなさない。
      f.bare=f.amount<.05&&growth>.35?(f.bare??0)+dt:0;
      // 実った植物は近くに種を落とす。混み合うほど芽生えにくい。
      if(!f.water&&f.amount>.5&&f.age>90&&growth>.2&&rng()<dt*.0035*growth*(1-(landPlants+seedlings.length)/plantCap)){
        for(let i=0;i<6;i++){
          const a=rng()*Math.PI*2, r=1+rng()*2.4, x=f.x+Math.cos(a)*r, z=f.z+Math.sin(a)*r;
          if(land.walkable(x,z)&&[...state.food,...seedlings].every(p=>Math.hypot(p.x-x,p.z-z)>.75)){
            seedlings.push({x,z,amount:.08,age:0,bare:0});break;
          }
        }
      }
    }
    // 食べ尽くされたまま回復しない植物と、寿命を迎えた植物は枯れる。
    const before=state.food.length;
    // 寿命で枯れた植物は、多くの場合その場に種を残して次の世代に入れ替わる。
    for(const f of state.food)if((f.age??0)>=lifeOfPlant(f)&&rng()<.75)seedlings.push({x:f.x,z:f.z,amount:.08,age:0,bare:0,water:f.water});
    state.food=state.food.filter(f=>(f.bare??0)<240&&(f.age??0)<lifeOfPlant(f));
    // 植物が極端に減ったら、土の中に残った種から芽吹く（種子バンク）。完全に消えた世界でも植生は戻る。
    // 水中の藻は季節の影響を受けにくく、空いた浅瀬に生える。
    if(algae+seedlings.filter(f=>f.water).length<algaeCap&&shallows.length&&rng()<dt*.05*(.4+growth*.5)){
      const p=shallows[Math.floor(rng()*shallows.length)];
      if(state.food.every(f=>Math.hypot(f.x-p.x,f.z-p.z)>.9))seedlings.push({x:p.x,z:p.z,amount:.1,age:0,bare:0,water:true});
    }
    if(growth>.25&&landPlants+seedlings.length<plantCap*.2&&seedBank.length&&rng()<dt*.15*growth){
      const f=seedBank[Math.floor(rng()*seedBank.length)];
      if([...state.food,...seedlings].every(p=>Math.hypot(p.x-f.x,p.z-f.z)>.75))seedlings.push({x:f.x,z:f.z,amount:.05,age:0,bare:0});
    }
    if(seedlings.length||state.food.length!==before)state.food=state.food.concat(seedlings);
  }
  /**
   * 開拓（v0.17）。エサを求めて島の縁に集まった空腹の個体が、その方角の土地を少しずつ切り開く。
   * 道具を使う種族（人）は3倍の力で切り開く。混み合っているほど進みやすい。
   * 圧力が溜まった方角に土地が張り出し（2〜3.5m）、何度も切り開かれた方角ほど遠くまで伸びるため、島はいびつに広がる。
   */
  function frontier(dt:number,crowd:number){
    // 生態系タイル（大規模世界）では開拓しない。土地はフィールドとして最初からある。
    if(state.tile)return;
    const claims=state.claims!;
    for(let i=0;i<CLAIM_BINS;i++)claims[i]*=Math.exp(-dt/1800);
    const tick=Math.floor(state.elapsed/2)!==Math.floor((state.elapsed-dt)/2);
    if(!tick)return;
    const lobes=state.lobes??[];
    const pushers=new Map<string,number>();
    for(const c of state.creatures){
      if(c.flying||c.health<=0||c.genes.fins&&land.swimmable(c.x,c.z))continue;
      const angle=Math.atan2(c.z,c.x), d=Math.hypot(c.x,c.z), edge=land.edgeAt(angle);
      // 縁の近く（8m以内）の個体は強く、内側でひどく空腹の個体も、向かう先の方角を少し押す。
      const near=d>=edge-8?1:c.hunger>.6?.25:0;
      if(!near)continue;
      const hungry=Math.max(0,c.hunger-.35)/.65, packed=crowd>=.8?.5:0;
      if(hungry<=0&&!packed)continue;
      const tools=usesTools(c)?3:1;
      const push=2*near*(hungry+packed)*tools*(isAdult(c)?1:.3);
      const bin=Math.floor(((angle/(Math.PI*2))%1+1)%1*CLAIM_BINS)%CLAIM_BINS;
      claims[bin]+=push;
      {const key=`${bin}:${c.species}`;pushers.set(key,(pushers.get(key)??0)+push*(tools>1?1:0));}
    }
    if(state.elapsed-(state.lastClaim??-1e9)<claimGap)return;
    let best=-1;
    for(let i=0;i<CLAIM_BINS;i++)if(claims[i]>=claimNeed&&(best<0||claims[i]>claims[best]))best=i;
    if(best<0)return;
    const center=(best+.3+rng()*.4)/CLAIM_BINS*Math.PI*2;
    claims[best]=0;
    if(land.edgeAt(center)-land.ring>=reachCap-1)return;
    state.lastClaim=state.elapsed;
    // 近くに張り出しがあれば、その先をさらに伸ばす。なければ新しく張り出す。
    const near=lobes.find(l=>{let d=Math.abs(center-l.a)%(Math.PI*2);if(d>Math.PI)d=Math.PI*2-d;return d<l.w*.45;});
    const grow=masterWorld?3+rng()*3:2+rng()*1.5;
    if(near){near.h=Math.min(reachCap,near.h+grow);near.w=Math.min(1.2,near.w+.03);}
    else if(lobes.length<MAX_LOBES)lobes.push({a:center,w:.16+rng()*.3,h:grow});
    else{const l=lobes.reduce((m,o)=>o.h<m.h?o:m);l.h=Math.min(reachCap,l.h+grow);}
    state.lobes=lobes;
    const before=(a:number)=>land.edgeAt(a);
    const span=near?near.w:lobes[lobes.length-1].w;
    const oldEdges=Array.from({length:33},(_,i)=>before(center+(i/32*2-1)*span));
    Object.assign(land,terrain(seed,settings,state.frontier??0,state.landMarks,state.lobes,reachCap));guardLand();
    state.landGrowth=(state.landGrowth??0)+1;
    state.landArea=land.landArea();
    nature.resync();survey();
    plantCap=Math.min(roomy(),Math.round(grassland*settings.food/100*1.4)+10)+Math.min(Math.max(0,MAX_PLANTS-roomy()),newGround());
    state.traces=fitTraces(state.traces,land.half);
    // 切り開いた土地には草花の種が届き、苗木も少し根づく。
    const fresh=(margin:number):Point=>{
      const k=Math.floor(rng()*33), a=center+(k/32*2-1)*span, r0=oldEdges[k]-.4, r1=land.edgeAt(a)-margin, r=r0+rng()*Math.max(0,r1-r0);
      return {x:Math.cos(a)*r,z:Math.sin(a)*r};
    };
    for(let i=0;i<30&&state.food.length<plantCap;i++){
      const p=fresh(.6);
      if(land.walkable(p.x,p.z)&&state.food.every(f=>Math.hypot(f.x-p.x,f.z-p.z)>.9))state.food.push({...p,amount:.3+rng()*.4,age:0,bare:0});
    }
    if(state.trees){
      for(let i=0;i<3;i++){
        const p=fresh(.8);
        if(land.walkable(p.x,p.z,.6)&&land.height(p.x,p.z)>.4)state.trees.push({...p,id:state.nextTree!++,height:2.5+rng()*3.8,growth:.05,age:0,life:TREE_LIFE*(.8+rng()*.5),yaw:rng()*6.28,tint:rng()});
      }
    }
    let pioneer:number|undefined, most=0;
    for(const [k,v] of pushers){const [bin,sp]=k.split(':').map(Number);if(bin===best&&v>most){most=v;pioneer=sp;}}
    record({t:state.elapsed,type:'frontier',id:state.landGrowth,generation:state.history.generation,species:pioneer});
  }
  /** 洞穴を掘れるか：力が強く脚が4本以上、または道具を使う種族。ヒレのある体は掘らない。 */
  /** 武器を持っているか：道具を使い、種族が武器の作り方を知っている。 */
  const armed=(c:Creature)=>usesTools(c)&&speciesOf(c)?.weapons!==undefined&&canUse(c.genes,'weapons');
  const digger=(c:Creature)=>!c.genes.fins&&((c.genes.strength>.6&&c.genes.legs>=4)||usesTools(c));
  /** 洞穴に向く場所：丘の斜面（高さ0.7以上で、1m先が0.25以上高い）。入口は下り側を向く。 */
  function caveSite(c:Creature):(Point&{yaw:number})|undefined{
    for(let i=0;i<10;i++){
      const a=rng()*Math.PI*2, r=1+rng()*9, x=c.x+Math.cos(a)*r, z=c.z+Math.sin(a)*r;
      if(!land.walkable(x,z,.5)||land.height(x,z)<.7)continue;
      const gx=land.height(x+.5,z)-land.height(x-.5,z), gz=land.height(x,z+.5)-land.height(x,z-.5);
      if(Math.hypot(gx,gz)<.25)continue;
      if(state.caves!.some(v=>distance(v,{x,z})<4)||state.nests.some(n=>distance(n,{x,z})<1.5))continue;
      return {x,z,yaw:Math.atan2(-gx,-gz)};
    }
    return undefined;
  }
  /** 洞穴の中にいるか（眠っている個体は外から狙われにくく、寒さ暑さもしのげる）。 */
  const inCave=(c:Creature)=>c.action==='sleep'&&!c.moving&&state.caves!.some(v=>v.progress>=1&&distance(v,c)<1.2);
  /**
   * 集落の仲間の種族か：同じ種族、親子の種族（集落の住人から分かれた種族など）、または人間への系統（原人より先）どうし。
   * 柵は仲間を通し、それ以外の動物を防ぐ。
   */
  function kinship(species:number,other:number){
    if(species===other)return true;
    const a=archive.find(s=>s.id===species), b=archive.find(s=>s.id===other);
    if(a?.ancestor===other||b?.ancestor===species)return true;
    const fa=archetype(formOf(a?.key??'')), fb=archetype(formOf(b?.key??''));
    return (fa?.primate??0)>=3&&(fb?.primate??0)>=3;
  }
  /** その場所が、柵で囲まれたほかの種族の集落の中か。 */
  const foreignFence=(c:Creature,x:number,z:number)=>towns.some(t=>t.abandoned===undefined&&(t.fence??0)>=1&&c.pen!==t.id&&!kinship(t.species,c.species)&&Math.hypot(x-t.x,z-t.z)<FENCE_RADIUS);
  /** 柵：ほかの種族の動物は、柵のできた集落の内側へ進めない（外へ出るのは自由）。 */
  function fenceStops(c:Creature,x:number,z:number){
    for(const t of towns){
      if(t.abandoned!==undefined||(t.fence??0)<1||kinship(t.species,c.species))continue;
      const now=Math.hypot(c.x-t.x,c.z-t.z), next=Math.hypot(x-t.x,z-t.z);
      if(c.pen===t.id){
        if(now<FENCE_RADIUS&&next>=FENCE_RADIUS)return true;
        continue;
      }
      if(next<FENCE_RADIUS&&next<now)return true;
    }
    return false;
  }
  /** 柵の内側にいる住人は、外の捕食者から狙われない。 */
  const fencedIn=(hunter:Creature,prey:Creature)=>towns.some(t=>t.abandoned===undefined&&(t.fence??0)>=1&&(prey.pen===t.id||kinship(t.species,prey.species))&&!kinship(t.species,hunter.species)&&
    distance(prey,t)<FENCE_RADIUS&&distance(hunter,t)>=FENCE_RADIUS);
  /** 集落の近くの水辺（陸の上で、すぐ隣が水の場所）。 */
  function shoreNear(t:Settlement):Point|undefined{
    // 魚の群れがいる岸を選ぶ。
    const school=nearest(t,(state.fish??[]).filter(f=>f.amount>=.25&&distance(f,t)<TOWN_RADIUS+14));
    if(school)for(let i=0;i<24;i++){
      const a=i/24*Math.PI*2+rng()*.2, r=1.4+(i%3)*.7, x=school.x+Math.cos(a)*r, z=school.z+Math.sin(a)*r;
      if(land.walkable(x,z,.4))return {x,z};
    }
    for(let i=0;i<60;i++){
      const a=rng()*Math.PI*2, r=2+rng()*16, x=t.x+Math.cos(a)*r, z=t.z+Math.sin(a)*r;
      if(!land.walkable(x,z,.4))continue;
      for(let k=0;k<6;k++){const b=k/6*Math.PI*2;if(land.swimmable(x+Math.cos(b)*.9,z+Math.sin(b)*.9))return {x,z};}
    }
    return undefined;
  }
  /**
   * 群れのリーダー（段階12）：集落の大人のうち、賢く強く、群れをまとめる力があり、経験を積んだ者がリーダーになる。
   * リーダーは約2分半ごとに群れの様子を見て指示を出す：外敵がいれば柵作りや狩り、蓄えが乏しければ狩りや釣り、
   * 住居が足りなければ家作り、ゆとりがあれば大きな家作りや柵作り。仲間は指示された仕事を優先する。
   */
  const huntFit=(c:Creature)=>c.health>.4&&isAdult(c)&&c.hunger<.85&&c.thirst<.75&&c.fatigue<.84&&c.stress<.72;
  function gatherHunt(t:Settlement, members:Creature[], quarry:Creature){
    const party=members.filter(c=>humanLineage(c)&&huntFit(c)&&c.genes.diet!=='plant')
      .sort((a,b)=>distance(a,t)-distance(b,t)||a.id-b.id).slice(0,7);
    if(party.length<MIN_HUNT_PARTY)return false;
    t.order={kind:'hunt',target:quarry.id,until:state.elapsed+85,party:party.map(c=>c.id)};
    record({t:state.elapsed,type:'order',id:t.leader??party[0].id,generation:party[0].generation,species:t.species,other:t.id,order:'hunt'});
    return true;
  }
  function canStrikeTogether(hunter:Creature,quarry:Creature){
    const expedition=homeTown(hunter)?.order;
    if(!expedition?.launched||predator(quarry))return false;
    const members=state.creatures.filter(c=>expedition.party?.includes(c.id)&&huntFit(c)&&
      c.action==='hunt'&&c.peer===quarry.id);
    return inFormation(members,quarry,6);
  }
  function coordinateHunt(t:Settlement){
    const order=t.order;
    if(order?.kind!=='hunt'||!order.party)return;
    const members=state.creatures.filter(c=>order.party!.includes(c.id)&&huntFit(c));
    const quarry=state.creatures.find(c=>c.id===order.target&&c.health>0&&!c.hidden&&c.pen===undefined&&!predator(c));
    if(members.length<MIN_HUNT_PARTY||!quarry){t.order=undefined;return;}
    if(!order.launched&&inFormation(members,t,4.5)){
      order.launched=true;
      for(const c of members)c.rethink=0;
    }
  }

  function penSpot(t:Settlement,c:Creature):Point|undefined{
    for(let i=0;i<12;i++){
      const a=(c.id*2.399+i*.85)% (Math.PI*2);
      const r=2.4+(i%3)*.85;
      const p={x:t.x+Math.cos(a)*r,z:t.z+Math.sin(a)*r};
      if(passable(c.genes,p.x,p.z))return p;
    }
  }

  function wildlifeNearPens(t:Settlement){
    if((t.fence??0)<1||state.elapsed-t.founded<150||
      state.creatures.length+state.eggs!.length+2>populationLimit(state))return;
    const keeper=state.creatures.find(c=>c.species===t.species&&humanLineage(c)&&isAdult(c));
    if(!keeper)return;
    for(const name of ['イノシシ','ニワトリ','ウシ']){
      const form=archetypeByName(name), genes=applyForm({...keeper.genes},form,1);
      if(state.creatures.some(c=>c.genes.form===form.id)||
        archive.some(entry=>entry.key===speciesKey(genes)))continue;
      const release:Point[]=[];
      for(let i=0;i<24&&release.length<2;i++){
        const a=i*2.399+t.id, rad=8.2+(i%5)*.9, x=t.x+Math.cos(a)*rad,z=t.z+Math.sin(a)*rad;
        if(passable(genes,x,z)&&!foreignFence(keeper,x,z)&&
          towns.every(v=>v.abandoned!==undefined||distance(v,{x,z})>FENCE_RADIUS+.5)&&
          [...state.creatures,...release].every(c=>distance(c,{x,z})>1.7))release.push({x,z});
      }
      if(release.length!==2)continue;
      const id=nextSpeciesId(archive);
      addSpecies({id,key:speciesKey(genes),name:speciesName(id,seed),born:state.elapsed,ancestor:null,peak:2,arrived:state.elapsed},genes);
      for(const point of release)state.creatures.push({...point,id:state.nextId++,genes:{...genes},species:id,
        hunger:.26,thirst:.2,fatigue:.1,age:lifeOf(genes)*MATURITY*1.5,health:1,stress:0,alert:0,loneliness:0,
        temperature:keeper.temperature,fertility:.25,action:'explore',angle:0,moving:false,memory:{},
        nocturnal:false,target:point,rethink:0,generation:1,parents:[],offspring:0,cooldown:40});
      record({t:state.elapsed,type:'arrival',id,species:id,generation:1});
      return;
    }
  }

  function raiseStock(t:Settlement,dt:number){
    if((t.fence??0)<1)return;
    const herd=state.creatures.filter(c=>c.pen===t.id&&c.health>0&&distance(c,t)<FENCE_RADIUS);
    for(const animal of herd){
      const kind=livestockKind(animal);
      if(!kind)continue;
      const feed=Math.min(t.store??0,dt*(kind==='cow'?.0007:.0004));
      t.store=limit((t.store??0)-feed);
      animal.hunger=limit(animal.hunger-feed*12);
      if(feed>0)animal.thirst=limit(animal.thirst-dt*.012);
      const harvest:Harvest|undefined=kind==='chicken'?'egg':kind==='cow'?'milk':undefined;
      if(!harvest||animal.id%2!==0||!isAdult(animal)||animal.hunger>.62||animal.thirst>.65||feed<=0)continue;
      if((animal.productAt??Infinity)>state.elapsed){animal.productAt??=state.elapsed+45;continue;}
      animal.productAt=state.elapsed+(harvest==='egg'?90:115);
      t.produce??={};
      const previous=t.produce[harvest]??0;
      t.produce[harvest]=previous+1;
      t.store=limit((t.store??0)+(harvest==='egg'?.07:.12));
      if(previous===0)record({t:state.elapsed,type:'harvest',id:t.id,generation:animal.generation,species:t.species,harvest});
    }
  }

  // ---- 資材（段階13）：木は木を切って、石は岩から、藁は草むらや葦から集め、集落の中心のそばに積んでおく ----
  const STOCK_GOAL:Record<Material,number>={wood:6,stone:5,straw:4};
  /** 家を建てる前に切り倒す木の範囲（家の中心からの距離、m）。 */
  const CLEAR_RADIUS=3.2;
  const stockOf=(t:Settlement,k:Material)=>t.stock?.[k]??0;
  const afford=(t:Settlement|undefined,cost:Cost)=>!t||(Object.keys(cost) as Material[]).every(k=>stockOf(t,k)>=(cost[k]??0));
  function pay(t:Settlement|undefined,cost:Cost){
    if(!t)return true;
    if(!afford(t,cost))return false;
    t.stock??={};
    for(const k of Object.keys(cost) as Material[])t.stock[k]=stockOf(t,k)-(cost[k]??0);
    return true;
  }
  /** いちばん足りない資材。足りていれば undefined。 */
  // 城を築いている集落は、石を多めに集める。
  const goal=(t:Settlement,k:Material)=>STOCK_GOAL[k]+(t.castle&&t.castle.progress<1&&k==='stone'?8:0);
  const lacking=(t:Settlement)=>(['wood','stone','straw'] as Material[]).filter(k=>stockOf(t,k)<goal(t,k)).sort((a,b)=>stockOf(t,a)/goal(t,a)-stockOf(t,b)/goal(t,b))[0];
  /** 資材をとる場所：木（立っている木）、石（岩）、藁（草むら・葦）。 */
  function sourceOf(kind:Material,t:Settlement,c:Creature):Point|undefined{
    if(kind==='wood')return nearest(c,standingTrees().filter(tr=>distance(tr,t)<TOWN_RADIUS+10&&distance(tr,t)>3));
    const type=kind==='stone'?['rock']:['grass','reed'];
    return nearest(c,land.features.filter(f=>type.includes(f.type)&&distance(f,t)<TOWN_RADIUS+(kind==='stone'?14:8)&&land.height(f.x,f.z)>-.1));
  }
  /** 木を切り倒す：木はなくなり、通り道が開ける。 */
  function fell(tree:Point){
    const before=(state.trees??[]).length;
    state.trees=(state.trees??[]).filter(tr=>tr!==tree);
    if(state.trees.length!==before){
      nature.resync();
      for(const c of state.creatures)if(c.perch!==undefined&&c.perch===(tree as Tree).id)descend(c,tree);
    }
  }
  /** 家を建てられる地面か（木は切り倒せるので数えない。岩・水・崖は不可）。 */
  const clearGround=(x:number,z:number,r:number,rocks=true)=>land.inside(x,z,.35+r)&&land.height(x,z)>.2&&
    [[1,0],[-1,0],[0,1],[0,-1]].every(([dx,dz])=>land.height(x+dx*r,z+dz*r)>.12)&&
    (!rocks||land.features.every(f=>f.type!=='rock'||Math.hypot(f.x-x,f.z-z)>f.radius+r))&&
    (state.caves??[]).every(v=>Math.hypot(v.x-x,v.z-z)>r+1.5);
  /** 家族の家（住居）。朽ちて消えた家は家族の家ではなくなる。 */
  const houseOf=(c:Creature)=>c.home===undefined?undefined:state.nests.find(n=>n.id===c.home&&(n.level??1)>=2&&n.species===c.species);
  const adultsIn=(id:number,except:Creature[]=[])=>state.creatures.filter(p=>p.home===id&&isAdult(p)&&!except.includes(p)).length;
  /** 夫婦の住まいをそろえる：どちらかの家に、もう一人が移り住む（家に大人がほかに二人以上いなければ）。 */
  function joinFamily(a:Creature,b:Creature){
    if(!houseOf(a))a.home=undefined;
    if(!houseOf(b))b.home=undefined;
    if(a.home!==undefined&&a.home===b.home)return;
    if(a.home!==undefined&&adultsIn(a.home,[a,b])<2)b.home=a.home;
    else if(b.home!==undefined&&adultsIn(b.home,[a,b])<2)a.home=b.home;
  }
  /** 人が入れる大きさの家を建てる余地：ほかの家（住居）から離れていて、畑や城と重ならない。 */
  const roomForHouse=(p:Point)=>state.nests.every(n=>n===p||(n.level??1)<2||Math.hypot(n.x-p.x,n.z-p.z)>=HOUSE_GAP)&&
    castleSpotsAll().every(k=>Math.hypot(k.x-p.x,k.z-p.z)>CASTLE_RADIUS+2.2)&&
    towns.every(t=>!t.field||t.abandoned!==undefined||Math.max(Math.abs(t.field.x-p.x),Math.abs(t.field.z-p.z))>FIELD_HALF+1.6);
  const castleSpotsAll=()=>towns.filter(t=>t.castle&&t.abandoned===undefined).map(t=>t.castle!);
  /** 畑の場所：集落の中心から少し離れた、平らで家のない場所。 */
  function placeField(t:Settlement){
    for(let i=0;i<24;i++){
      const a=rng()*Math.PI*2, r=7+rng()*5, x=t.x+Math.cos(a)*r, z=t.z+Math.sin(a)*r;
      const corners=clearGround(x,z,FIELD_HALF*1.3);
      if(corners&&state.nests.every(n=>Math.hypot(n.x-x,n.z-z)>FIELD_HALF+((n.level??1)>=2?2.2:.6))&&(t.castle?Math.hypot(t.castle.x-x,t.castle.z-z)>CASTLE_RADIUS+FIELD_HALF+1:true)){
        t.field={x,z,till:0,crop:0};return;
      }
    }
  }
  /** 城の場所：集落の中心のそば。家と畑から離れ、土台が収まる場所。 */
  function placeCastle(t:Settlement){
    for(let i=0;i<60;i++){
      const a=rng()*Math.PI*2, r=6.5+rng()*(FENCE_RADIUS-12), x=t.x+Math.cos(a)*r, z=t.z+Math.sin(a)*r;
      // 岩は城の石垣の下に埋まるので数えない。寝床（巣）は城の外へ移せるので、家だけを避ける。
      if(clearGround(x,z,CASTLE_RADIUS*.85,false)&&state.nests.every(n=>(n.level??1)<2||Math.hypot(n.x-x,n.z-z)>CASTLE_RADIUS+2.2)&&
        (!t.field||Math.hypot(t.field.x-x,t.field.z-z)>CASTLE_RADIUS+FIELD_HALF*1.5+.5)&&Math.hypot(t.x-x,t.z-z)>CASTLE_RADIUS+1){
        t.castle={x,z,progress:0};
        // 城の場所にあった寝床（巣）はなくなる（住んでいた者は別の寝床を探す）。
        state.nests=state.nests.filter(n=>(n.level??1)>=2||Math.hypot(n.x-x,n.z-z)>CASTLE_RADIUS+.6);
        return;
      }
    }
  }
  /** 畑仕事の内容：耕す・植える・収穫する。育っている途中は仕事がない。 */
  const fieldWork=(t:Settlement)=>!t.field?undefined:t.field.till<1?'till':t.field.crop<=0?'plant':t.field.crop>=1?'harvest':undefined;
  const fieldSpot=(t:Settlement,c:Creature)=>{const f=t.field!, a=c.id*1.7+rng()*.8;return {x:f.x+Math.cos(a)*FIELD_HALF*.7*rng(),z:f.z+Math.sin(a)*FIELD_HALF*.7*rng()};};
  /** 城の土台ができた：その場所を通れなくし、上にいた生き物は外へ出す。 */
  function raiseCastle(k:Point){
    refreshCastles();
    for(const p of state.creatures){
      const d=Math.hypot(p.x-k.x,p.z-k.z), need=CASTLE_RADIUS+bodyRadius(p.genes)+.05;
      if(p.flying||p.perch!==undefined||d>=need)continue;
      const a=d>1e-3?Math.atan2(p.z-k.z,p.x-k.x):rng()*Math.PI*2;
      p.x=k.x+Math.cos(a)*need;p.z=k.z+Math.sin(a)*need;p.target={x:p.x,z:p.z};p.path=undefined;p.rethink=0;
    }
  }
  function lead(t:Settlement){
    // リーダーは亡くなるか、集落から遠く離れるまで続ける。
    let leader=state.creatures.find(c=>c.id===t.leader&&c.species===t.species&&distance(c,t)<30);
    if(!leader)t.leader=undefined;
    const members=state.creatures.filter(c=>c.species===t.species&&isAdult(c)&&distance(c,t)<TOWN_RADIUS+10);
    if(members.length<3){t.order=undefined;return;}
    if(!leader){
      // 経験は年とともに増えるが、寿命の近い者は選ばれにくい（すぐに代替わりしないように）。
      const merit=(c:Creature)=>{const life=c.age/lifeOf(c.genes);return c.genes.intelligence*.5+c.genes.strength*.25+c.genes.social*.25+Math.min(1,life*4)*.25-(life>.75?.4:0);};
      leader=members.reduce((m,c)=>merit(c)>merit(m)?c:m);
      t.leader=leader.id;t.order=undefined;
      record({t:state.elapsed,type:'leader',id:leader.id,generation:leader.generation,species:t.species,other:t.id});
    }
    // 文明人のリーダーがいる集落には、畑の場所を決めておく（指示がなくても住人が耕し始める）。
    if(!t.field&&canUse(leader.genes,'field'))placeField(t);
    if(t.order&&state.elapsed>=t.order.until)t.order=undefined;
    coordinateHunt(t);
    if(t.order||state.elapsed-(t.orderAt??-1e9)<150)return;
    t.orderAt=state.elapsed;
    const g=leader.genes, armedKin=members.some(armed), human=humanLineage(leader);
    const danger=state.creatures.find(p=>p.species!==t.species&&(human?predator(p):p.genes.diet!=='plant')&&!p.flying&&distance(p,t)<12);
    const huts=state.nests.filter(n=>n.species===t.species&&(n.level??1)>=2&&distance(n,t)<TOWN_RADIUS);
    const hungry=members.reduce((s,c)=>s+c.hunger,0)/members.length;
    const prey=state.creatures.filter(p=>p.species!==t.species&&p.pen===undefined&&(human?!predator(p):p.genes.diet!=='meat')&&distance(p,t)<22&&!p.flying&&
      state.creatures.filter(o=>o.species===p.species).length>=(human?3:6)).sort((a,b)=>distance(a,t)-distance(b,t))[0];
    const give=(want:OrderKind,extra:Partial<Order>={})=>{
      // 資材が足りない仕事は、先に資材集めを指示する（段階13）。
      const cost=want==='build'?COSTS.house:want==='house'?COSTS.big:want==='castle'?COSTS.castle:want==='fence'&&!t.fencePaid?COSTS.fence:undefined;
      const kind:OrderKind=cost&&!afford(t,cost)&&canUse(g,'tools')?'collect':want;
      t.order={kind,until:state.elapsed+120,...(kind===want?extra:{})};t.lastOrder=kind;
      record({t:state.elapsed,type:'order',id:leader!.id,generation:leader!.generation,species:t.species,other:t.id,order:kind});
    };
    if(danger&&(t.fence??0)<1&&canUse(g,'fence'))return give('fence');
    // 危ない動物を追い払う狩りは、続けて出さない（ほかの仕事が止まらないように）。
    if(danger&&armedKin&&!human&&t.lastOrder!=='hunt')return give('hunt',{target:danger.id});
    if((t.store??0)<.35&&hungry>.3){
      if(prey&&armedKin){
        if(!human)return give('hunt',{target:prey.id});
        if(!danger&&gatherHunt(t,members,prey))return;
      }
      const spot=canUse(g,'fishing')?shoreNear(t):undefined;
      if(spot)return give('fish',{spot});
    }
    // 城（侍から）：大きな家が二つ以上ある集落は、みんなで城を築く。
    if(canUse(g,'castle')&&(t.castle?.progress??0)<1&&huts.filter(n=>n.level===3).length>=2&&(t.store??0)>.25){
      if(!t.castle)placeCastle(t);
      if(t.castle)return give('castle');
    }
    if(huts.length<Math.min(8,Math.ceil(members.length/2))&&state.nests.length<MAX_NESTS){
      // 住居が足りない：建てる場所を決め（まだ巣がなければ新しく）、みんなで建てる。
      if(!state.nests.some(n=>n.species===t.species&&(n.level??1)<2&&n.vacantAt===undefined&&distance(n,t)<TOWN_RADIUS&&roomForHouse(n))){
        for(let i=0;i<12;i++){
          const a=rng()*Math.PI*2, r=5+rng()*(FENCE_RADIUS-8), x=t.x+Math.cos(a)*r, z=t.z+Math.sin(a)*r;
          if(clearGround(x,z,2.2)&&roomForHouse({x,z})&&(!t.field||Math.hypot(t.field.x-x,t.field.z-z)>FIELD_HALF*1.5+2)&&(!t.castle||Math.hypot(t.castle.x-x,t.castle.z-z)>CASTLE_RADIUS+2.2)){
            state.nests.push({x,z,id:state.nextNest++,species:t.species,strength:1,built:state.elapsed});break;
          }
        }
      }
      return give('build');
    }
    const hut=huts.find(n=>n.level===2);
    if(hut&&canUse(g,'house')&&(t.store??0)>.3)return give('house',{target:hut.id});
    // 畑（文明人から）：実ったら収穫、耕し終わっていなければ耕しに行かせる。
    if(canUse(g,'field')&&t.field&&(t.field.crop>=1||t.field.till<1))return give('farm');
    if((t.fence??0)<1&&canUse(g,'fence')&&(t.store??0)>.25)return give('fence');
    const spot=canUse(g,'fishing')&&(t.store??0)<.7?shoreNear(t):undefined;
    if(spot)return give('fish',{spot});
  }
  function step(dt:number, daylight:number){
    state.elapsed+=dt;
    const env=environment(seed,settings,state.elapsed);
    const born:Creature[]=[];
    const living=state.creatures.length;
    const support=capacity(state,settings);
    const crowd=state.creatures.reduce((sum,c)=>sum+foodDemand(c.genes),0)/support;
    const counts=new Map<number,number>();
    for(const c of state.creatures)counts.set(c.species,(counts.get(c.species)??0)+1);
    plants(dt,env.growth,env.temperature,env.rain);
    nature.tick(dt,env);
    // 痕跡と分解（Phase 6・7）：獣道は通らなければ戻り、亡きがらは少しずつ分解されて土の栄養になる。
    if(state.traces){
      if(Math.floor(state.elapsed)!==Math.floor(state.elapsed-dt))weatherTraces(state.traces,1);
      for(const k of state.carcasses??[]){const rot=Math.min(k.amount,dt*.003);k.amount-=rot;enrich(state.traces,k,rot*2.2);}
      if(state.carcasses?.some(k=>k.amount<=.01))state.carcasses=state.carcasses.filter(k=>k.amount>.01);
    }
    // 木の実：育ちきった広葉樹に、草木の育つ季節ほど早く実る（1つ約8分）。
    for(const t of state.trees??[])if(t.dead===undefined&&t.growth>.8&&fruitTree(t,settings.biome)&&(t.fruit??0)<MAX_FRUIT)
      t.fruit=Math.min(MAX_FRUIT,(t.fruit??0)+dt/480*Math.max(.15,env.growth));
    incubate(dt,env.temperature,born);
    disease(dt);
    speciate(dt);
    arrive(dt);
    frontier(dt,living/support);
    observeTerritories(dt);
    for(const f of state.fish??[])f.amount=Math.min(1,f.amount+dt*.0012);
    // 巣は使われないと少しずつ朽ちる（約30分で消える）。誰も住まなくなった家も、約45分で朽ちて消える（住人が眠ると元に戻る）。
    for(const n of state.nests){
      n.strength-=dt/((n.level??1)>=2?2700:1800);
      if(n.provisions!==undefined)n.provisions=spoil(n.provisions,dt,env.temperature);
    }
    if(state.nests.some(n=>n.strength<=0))state.nests=state.nests.filter(n=>n.strength>0);
    // 洞穴は使われないとゆっくり埋もれる（約4時間）。掘りかけの洞穴は約1時間で崩れる。
    for(const v of state.caves!)v.strength-=dt/(v.progress>=1?14400:3600);
    if(state.caves!.some(v=>v.strength<=0))state.caves=state.caves!.filter(v=>v.strength>0);
    // 住む者がいなくなった集落は無人になる。
    // 集落どうしの関係は時とともに薄れる（両側を同じ値に保つ）。
    for(const t of towns)if(t.ties)for(const k of Object.keys(t.ties)){
      const other=towns.find(o=>o.id===Number(k));
      if(!other){delete t.ties[k];continue;}
      // 近すぎる集落どうしの関係は薄れず、境の争いでしだいに悪くなる（段階13）。
      if(t.id<other.id){const v=t.ties[k]*(1-dt*.00005);if(Math.abs(v)<.01&&distance(t,other)>=CLASH_DISTANCE){delete t.ties[k];delete other.ties?.[t.id];}else setTie(t,other,v);}
    }
    for(const t of towns){
      if(t.abandoned!==undefined)continue;
      const homes=state.nests.filter(n=>n.species===t.species&&(n.level??1)>=2&&distance(n,t)<TOWN_RADIUS).length;
      const people=state.creatures.some(c=>c.species===t.species&&distance(c,t)<TOWN_RADIUS+10);
      if(homes<2||!people){t.abandoned=state.elapsed;t.festival=undefined;record({t:state.elapsed,type:'abandoned',id:t.id,generation:state.history.generation,species:t.species});continue;}
      if(t.custom===undefined)foundCulture(t);
      // 蓄え：周りの実った植物から少しずつたまる。
      const ripe=state.food.filter(f=>!f.water&&f.amount>.5&&distance(f,t)<7).length;
      t.store=limit((t.store??0)+dt*.00007*Math.min(ripe,12));
      if((t.fence??0)>=1&&state.elapsed-(t.wildlifeChecked??-100)>65){
        t.wildlifeChecked=state.elapsed;
        wildlifeNearPens(t);
      }
      raiseStock(t,dt);
      // 畑の作物は、植えたあと季節に応じて育つ（寒いとゆっくり、約4分で実る）。
      if(t.field&&t.field.till>=1&&t.field.crop>0&&t.field.crop<1)t.field.crop=Math.min(1,t.field.crop+dt*.0045*(env.temperature<4?.3:1));
      lead(t);
      // 境の争い：ほかの集落が近すぎると、少しずつ仲が悪くなり、一定より悪くなると境で争いが起きる。
      for(const u of towns){
        if(u.id<=t.id||u.abandoned!==undefined||distance(t,u)>=CLASH_DISTANCE)continue;
        const before=tie(t,u), after=before-dt*.0005*(1-distance(t,u)/CLASH_DISTANCE+.3);
        setTie(t,u,after);
        if(before>=-.2&&after<-.2)record({t:state.elapsed,type:'clash',id:t.id,other:u.id,generation:state.history.generation,species:t.species});
      }
      // 祭り：蓄えがあり、日が暮れたころに、ときどき開かれる（夜のあいだ、約1時間に1回の割合）。
      if(t.festival!==undefined&&state.elapsed>t.festival)t.festival=undefined;
      if(t.festival===undefined&&(t.store??0)>.2&&daylight<.45&&rng()<dt/3600){
        t.festival=state.elapsed+150;t.store=limit((t.store??0)-.1);
        record({t:state.elapsed,type:'festival',id:t.id,generation:state.history.generation,species:t.species,custom:t.custom});
      }
    }
    const visiting=new Set(state.creatures.filter(c=>c.visit!==undefined).map(c=>c.species));
    // 感覚（PROJECT LIVING WORLD Phase 3）：明るさ・霧・風と、視線をさえぎる木や岩。
    const senseWorld:SenseWorld={daylight,fog:env.fog,windAngle:env.windAngle,wind:env.wind,obstacles:land.obstacles};
    const profiles=new Map<number,SenseProfile>();
    const profileOf=(c:Creature)=>{let p=profiles.get(c.id);if(!p){p=senseProfile(c.genes,c.nocturnal);profiles.set(c.id,p);}return p;};
    /** 気づくか：見える・聞こえる・匂う。隠れている相手は、すぐそばでなければ気づかない。 */
    const perceives=(c:Creature,p:Creature)=>(!p.hidden||distance(c,p)<1.6)&&notice(c,profileOf(c),p,bodySize(p.genes),p.velocity??(p.moving?p.genes.speed:0),senseWorld)!==undefined;
    for(const c of state.creatures){
      if(c.health<=0)continue;
      const g=c.genes;
      const life=lifeOf(g), adult=isAdult(c), elder=c.age>life*ELDER;
      const human=humanLineage(c);
      if(c.gesture&&c.gesture.until<=state.elapsed)c.gesture=undefined;
      if(c.hidden&&c.action!=='hide')c.hidden=undefined;
      const pen=c.pen===undefined?undefined:towns.find(t=>t.id===c.pen&&t.abandoned===undefined&&(t.fence??0)>=1);
      if(c.pen!==undefined&&!pen){c.pen=undefined;c.rethink=0;}
      // 自分を狙う狩りや近くの捕食者は、気づいたときだけ脅威になる（Phase 3）。
      const threat=nearest(c,state.creatures.filter(p=>p!==c&&
        (human?p.health>0&&((p.action==='hunt'&&p.peer===c.id)||predator(p)&&distance(c,p)<7)&&!fencedIn(p,c):
          p.action==='hunt'&&p.peer===c.id)&&perceives(c,p)));
      if(human&&threat&&c.action!=='flee'&&c.action!=='hide')c.rethink=0;
      c.age+=dt*aging;
      c.cooldown=Math.max(0,c.cooldown-dt*aging);
      const strain=climateStress(g,env.temperature);
      const swimming=g.fins&&inWater(c)&&!c.flying;
      const efficiency=habitatEfficiency(g,swimming);
      // The previous step's locomotion incurs a cost, including during offline catch-up.
      const travelCost=c.moving?1+.45*(1/efficiency-1):1;
      const appetite=foodDemand(g);
      c.hunger=limit(c.hunger+dt*.0046*g.metabolism*appetite*(1+strain*1.1)*travelCost*(adult?1:.8)*(1+(c.sick??0)*.5));
      c.thirst=limit(c.thirst+dt*(.004+Math.max(0,env.temperature-20)*.0001*(1.2-g.heat*.6))*(1-env.rain*.6));
      c.fatigue=limit(c.fatigue+dt*(c.action==='hunt'?.014:.0045)*travelCost);
      // 飛ぶのは疲れ、空腹が早まる。
      if(c.flying&&c.moving){c.hunger=limit(c.hunger+dt*.002);c.fatigue=limit(c.fatigue+dt*.003);}
      if(swimming)c.thirst=limit(c.thirst-dt*.2);
      c.stress=limit(c.stress+dt*(threat&&distance(c,threat)<7?.13:-.09));
      // 追われる経験は臆病さを、仲間と遊ぶ経験は社交性を少し育てる（Phase 2）。
      if(threat&&distance(c,threat)<5){learnTemper(c,{bold:-dt*.0015});touchBond(c,threat.id,{fear:dt*.06},state.elapsed);}
      // そばで眠る・休む仲間とは、少しずつ信頼が深まる。関係はゆっくり薄れる。
      if((c.action==='sleep'||c.action==='rest')&&!c.moving&&Math.floor(state.elapsed/4)!==Math.floor((state.elapsed-dt)/4))
        for(const p of state.creatures)if(p!==c&&p.species===c.species&&(p.action==='sleep'||p.action==='rest')&&distance(p,c)<2.5)touchBond(c,p.id,{trust:.03,affinity:.02},state.elapsed);
      fadeBonds(c,dt);
      if(c.action==='play'&&!c.moving)learnTemper(c,{social:dt*.001,curious:dt*.0005});
      c.alert=c.stress;
      c.temperature+=(env.temperature+daylight*4-c.temperature)*dt*.05;
      const ready=adult&&!elder&&c.cooldown<=0&&c.hunger<.6&&c.thirst<.65&&c.health>.6;
      // 多様性（段階11）：数の多い種族ほど子が生まれにくく、少ない種族ほど生まれやすい（同じ食べ物や場所の取り合い）。
      const share=(counts.get(c.species)??1)/Math.max(1,living), niche=counts.size<3?1:Math.max(.2,Math.min(1.35,1.45-share*2.1));
      c.fertility=limit(c.fertility+dt*(ready?.018*(.5+g.fertility)*(1.3-Math.min(1.2,crowd*.8))*(1-strain*.85)*niche:-.05));
      const forager=adult&&canProvision(g);
      const ownsNest=(n:Nest)=>n.vacantAt===undefined&&n.species===c.species;
      if(c.provisions){
        const remaining=spoil(c.provisions.amount,dt,env.temperature);
        c.provisions=remaining===undefined?undefined:{...c.provisions,amount:remaining};
        if(c.provisions&&c.hunger>.72)c.provisions.amount=feedFrom(c,c.provisions.amount,.58);
      }
      const close=nearest(c,state.creatures.filter(p=>p!==c&&p.genes.diet===g.diet&&p.action!=='sleep'));
      c.loneliness=limit(c.loneliness+dt*(close&&distance(c,close)<4?-.12:.027));
      c.rethink-=dt;
      if(c.rethink<=0&&c.perch===undefined){
        const avoid=c.memory.avoid??[];
        // 行けない場所：最近つまずいた場所と、水や陸で隔てられた別の場所（分かれた池の藻など）。
        const region=regionOf(grid(g),c);
        const reachable=(p:Point)=>avoid.every(a=>distance(a,p)>1.2)&&(region===0||regionOf(grid(g),p)===region);
        let plant:Food|undefined;
        let bestMeal=Infinity;
        const perceivedDanger=threat??nature.hazard(c);
        if(perceivedDanger&&distance(c,perceivedDanger)<7)rememberSite(c.memory,'riskSites',c,.65,state.elapsed);
        const riskAt=(p:Point)=>knownRisk(c.memory,p,state.elapsed);
        const foodCost=(f:Food)=>distance(c,f)/habitatEfficiency(g,Boolean(f.water));
        const learnedCost=(f:Food)=>foodCost(f)-foodExperience(c.memory,f,state.elapsed)*2.5+
          riskAt(f)*(1-Math.max(0,c.hunger-.55))*5;
        // 食べ物は、見える・匂う範囲にあるか、前に食べた場所として覚えているものだけを候補にする（Phase 3）。
        const senses=profileOf(c), light=senses.night+(1-senses.night)*daylight;
        const foodRange=Math.max(senses.sight*light*(1-env.fog*.5),senses.smell*(1+env.wind*.3));
        for(const f of state.food){
          if(f.amount<=.13||(!g.fins&&f.water))continue;
          if(distance(c,f)>foodRange&&foodExperience(c.memory,f,state.elapsed)<=0)continue;
          if(!reachable(f))continue;
          const cost=learnedCost(f);
          if(cost<bestMeal){plant=f;bestMeal=cost;}
        }
        const rememberedFood=c.memory.food;
        const familiarFood=rememberedFood&&plant
          ?state.food.find(f=>distance(f,rememberedFood)<.01&&f.amount>.15&&reachable(f)&&
            (g.fins||!f.water)&&learnedCost(f)<bestMeal+(c.memory.foodSites?.length?.25:2)):undefined;
        const meal=familiarFood??plant;
        // 水場は遠くからでも見えるが、見えない範囲の水場は覚えていなければ行けない（Phase 3）。
        const pond=nearest(c,shore.filter(w=>(distance(c,w)<senses.sight*1.8*light||(c.memory.water&&distance(w,c.memory.water)<4))&&reachable(w)));
        const prey=adult?nearest(c,state.creatures.filter(p=>p!==c&&!p.hidden&&p.pen===undefined&&p.genes.diet!=='meat'&&distance(c,p)<(armed(c)?22:13)&&(g.fins||!inWater(p)||p.flying)&&p.perch===undefined&&!inCave(p)&&!fencedIn(c,p)&&!(usesTools(c)&&(p.species===c.species||(counts.get(p.species)??0)<=5))&&(counts.get(p.species)??0)>3&&(!p.flying||canFly(g))&&!c.parents.includes(p.id)&&!p.parents.includes(c.id)&&perceives(c,p))):undefined;
        const mate=c.fertility>.3&&adult?nearest(c,state.creatures.filter(p=>distance(c,p)<16&&compatible(c,p))):undefined;
        // 同じ種族の巣が近くにあれば、そこで眠る。
        const occupied=nearest(c,state.nests.filter(n=>n.vacantAt===undefined&&n.species===c.species&&distance(n,c)<14&&reachable(n)));
        const vacant=nearest(c,state.nests.filter(n=>availableNest(n,c)&&distance(n,c)<6&&reachable(n)));
        const home=nearest<Point>(c,[...(occupied?[occupied]:[]),
          ...state.caves!.filter(v=>v.species===c.species&&v.progress>=1&&distance(v,c)<14&&reachable(v))]);
        // 家族の家があれば、そこへ帰って眠る。
        const family=houseOf(c);
        if(!family&&c.home!==undefined)c.home=undefined;
        const rest=waterOnly(g)?{x:c.x,z:c.z}:family&&distance(family,c)<TOWN_RADIUS*2.5?family:home??vacant??c.memory.bed??{x:c.x,z:c.z};
        const danger=perceivedDanger??(c.memory.danger&&distance(c,c.memory.danger)<3&&c.stress>.24?c.memory.danger:undefined);
        // 群れ：社交的な個体は、同じ種族の仲間の近くを歩き回る。
        const kin=state.creatures.filter(p=>p!==c&&p.species===c.species&&distance(c,p)<11);
        // 散策先は、いくつかの候補のうち混み合っていない場所を選ぶ（みんなが一か所に集まり続けないように）。
        const crowdAt=(p:Point,r=3.5)=>state.creatures.reduce((n,o)=>o!==c&&Math.hypot(o.x-p.x,o.z-p.z)<r?n+1:n,0);
        const explorationCost=(p:Point)=>crowdAt(p)+riskAt(p)*4;
        let drift=place(), driftCrowd=explorationCost(drift);
        for(let i=0;i<3;i++){const p=place(), n=explorationCost(p);if(n<driftCrowd){drift=p;driftCrowd=n;}}
        // 群れで暮らす種族は仲間の近くを歩くが、仲間がすでに大勢いるところへは寄らない。
        // 道具を使う種族（人間への系統など）は、住居のまわりに集まって暮らす。
        if(g.social>.45&&kin.length>=2&&usesTools(c)){
          const cx=kin.reduce((s,p)=>s+p.x,0)/kin.length, cz=kin.reduce((s,p)=>s+p.z,0)/kin.length;
          for(let i=0;i<8;i++){const x=cx+(rng()*2-1)*2.5, z=cz+(rng()*2-1)*2.5;if(passable(g,x,z)&&riskAt({x,z})<=Math.max(.2,riskAt(drift))){drift={x,z};break;}}
        }else if(g.social>.45&&kin.length>=2&&kin.length<6){
          const cx=kin.reduce((s,p)=>s+p.x,0)/kin.length, cz=kin.reduce((s,p)=>s+p.z,0)/kin.length;
          for(let i=0;i<8;i++){const x=cx+(rng()*2-1)*4, z=cz+(rng()*2-1)*4;if(passable(g,x,z)&&explorationCost({x,z})<5){drift={x,z};break;}}
        }
        // A resident ordinarily explores near its resting site. Occasional long trips
        // remain possible, and hunger, thirst and courtship can take it elsewhere.
        if(g.fins&&c.memory.bed&&rng()<.72){
          const bed=c.memory.bed;
          for(let i=0;i<6;i++){
            const x=bed.x+(rng()*2-1)*5, z=bed.z+(rng()*2-1)*5;
            if(passable(g,x,z)&&riskAt({x,z})<=Math.max(.2,riskAt(drift))){drift={x,z};break;}
          }
        }
        // 子育て：幼い子は親についていく。
        const parent=!adult?state.creatures.find(p=>p.id===c.parents[0]&&p.health>0)??state.creatures.find(p=>p.id===c.parents[1]&&p.health>0):undefined;
        const options:{action:Action; score:number; target:Point; peer?:number; plantTarget?:true; site?:Point&{yaw:number}}[]=[
          {action:'walk',score:.16+rng()*.12,target:drift},
          {action:'explore',score:.19+g.curiosity*.17*(adult?1:.6)+rng()*.12,target:drift},
          {action:'sleep',score:c.fatigue*1.23+(c.nocturnal?daylight:1-daylight)*.22+(elder?.08:0)+env.storm*.25+env.snow*.1+(c.sick??0)*.5,target:rest},
        ];
        if(adult&&occupied&&(occupied.scarcity??0)>=NEST_HUNGER_SECONDS&&!hasEggs(occupied)&&
          (state.nests.length<MAX_NESTS||state.nests.some(n=>n.vacantAt!==undefined))){
          const site=relocationSite(c,occupied);
          if(site&&reachable(site))options.push({action:'relocate',score:.73+c.hunger*.44-c.thirst*.28,target:site});
        }
        let rival=contestRival(c,meal,occupied);
        // 境の争い：仲の悪い近くの集落の住人と出会うと、気の強い大人は追い払おうとする。
        if(!rival&&adult&&g.aggression>.3&&c.health>.5&&(c.contestUntil??0)<=state.elapsed){
          const mine=homeTown(c);
          const foes=mine?towns.filter(u=>u!==mine&&u.abandoned===undefined&&distance(u,mine)<CLASH_DISTANCE&&tie(mine,u)<-.2):[];
          if(foes.length)rival=nearest(c,state.creatures.filter(o=>o!==c&&isAdult(o)&&o.health>0&&!o.flying&&o.perch===undefined&&distance(o,c)<6&&
            !closeFamily(c,o)&&foes.some(u=>o.species===u.species&&distance(o,u)<distance(o,mine!))));
        }
        if(rival)options.push({action:'contest',score:.57+g.aggression*.42+c.hunger*.10-c.fatigue*.32,target:rival,peer:rival.id});
        // 知能の高い個体は、遠くの食べ物でも迷わず目指す。
        if(meal&&g.diet!=='meat')options.push({action:'eat',score:c.hunger*(1.62-Math.min(foodCost(meal),16)*.024*(1.25-g.intelligence*.5)),target:meal,plantTarget:true});
        if(forager&&c.thirst<.76&&c.fatigue<.82){
          const destination=c.provisions&&state.nests.find(n=>n.id===c.provisions?.nest&&ownsNest(n)&&reachable(n));
          const depot=destination||occupied;
          if(c.provisions&&depot){
            c.provisions.nest=depot.id;
            options.push({action:'provision',score:.83-distance(c,depot)*.012,target:depot});
          }else if(!c.provisions&&occupied&&meal&&!meal.water&&meal.amount>.24&&c.hunger<.62&&
            distance(occupied,meal)<16&&distance(c,meal)<13&&(occupied.scarcity??0)<NEST_HUNGER_SECONDS){
            const hungryChild=state.creatures.some(child=>child.health>0&&!isAdult(child)&&child.parents.includes(c.id)&&
              child.hunger>.32&&distance(child,occupied)<CHILD_FEED_RADIUS);
            if(hungryChild||(occupied.provisions??0)<.27){
              options.push({action:'gather',score:(hungryChild?.8:.52)-foodCost(meal)*.025,target:meal});
            }
          }
        }
        if(g.diet!=='meat'&&c.hunger>.48){
          const pantry=nearest(c,state.nests.filter(n=>ownsNest(n)&&(n.provisions??0)>.035&&distance(n,c)<9&&reachable(n)));
          if(pantry&&passable(g,pantry.x,pantry.z)){
            options.push({action:'pantry',score:c.hunger*1.75-distance(c,pantry)*.032,target:pantry});
          }
        }
        if(pond)options.push({action:'drink',score:c.thirst*1.52-distance(c,pond)*.013,target:pond});
        // 遊び：同じ種族の仲間と。さびしいときや子どものうちに多く、すでに混み合っている相手のところへは行かない。
        if(close&&close.species===c.species&&(c.loneliness>.15||!adult)){
          const around=state.creatures.reduce((n,o)=>o!==c&&o!==close&&distance(o,close)<3.5?n+1:n,0);
          if(around<5)options.push({action:'play',score:.1+g.social*.2+c.loneliness*.38-c.fatigue*.33-c.hunger*.25+(adult?0:.12)-around*.04,target:close,peer:close.id});
        }
        // 卵：肉食・雑食の成体は、ほかの種族の守られていない卵を食べることがある。
        const clutch=adult&&g.diet!=='plant'&&c.hunger>.35?nearest(c,state.eggs!.filter(e=>e.species!==c.species&&distance(c,e)<10&&
          !state.creatures.some(p=>p.species===e.species&&isAdult(p)&&distance(p,e)<2))):undefined;
        if(clutch&&!human)options.push({action:'hunt',score:c.hunger*1.3-distance(c,clutch)*.03,target:clutch});
        // 武器を持つ人間は、お腹がすくと積極的に狩りに出る（獲物は集落のたき火で焼いて食べる）。
        // 死肉を食べる（Phase 6）：肉食・雑食の生き物は、気づいた亡きがらを食べる。
        if(g.diet!=='plant'&&adult&&!waterOnly(g)){
          const meat=nearest(c,(state.carcasses??[]).filter(k=>k.species!==c.species&&k.amount>.05&&(distance(c,k)<senses.sight*light*.9||distance(c,k)<senses.smell*(1+env.wind))&&reachable(k)));
          if(meat)options.push({action:'scavenge',score:c.hunger*1.25-distance(c,meat)*.03,target:meat});
        }
        if(prey&&!human&&g.diet!=='plant'&&(c.huntRest??0)<=state.elapsed)options.push({action:'hunt',score:c.hunger*1.48+g.aggression*.23+(armed(c)&&homeTown(c)&&c.hunger>.3?.25:0)-distance(c,prey)*.036-c.fatigue*.23,target:prey,peer:prey.id});
        if(parent&&distance(c,parent)>2.2&&c.age<lifeOf(g)*MATURITY*.7)options.push({action:'follow',score:.55+(1-c.age/(lifeOf(g)*MATURITY))*.3-c.fatigue*.3,target:parent,peer:parent.id});
        // 道具を使う種族：巣を住居に建て替え、集落の周りに種をまく。
        // 住居と集落は火を使う初期人類から、種まき（農耕）は人類から（図鑑の型を持つ系統の場合）。
        if(adult&&usesTools(c)&&canUse(g,'fire')&&c.hunger<.6&&c.fatigue<.65){
          const site=nearest(c,state.nests.filter(n=>n.vacantAt===undefined&&n.species===c.species&&(n.level??1)<2&&distance(n,c)<16&&roomForHouse(n)));
          if(site)options.push({action:'build',score:.32+g.intelligence*.3-c.hunger*.2-distance(c,site)*.01,target:site});
          const town=nearest(c,towns.filter(t=>t.species===c.species&&t.abandoned===undefined&&distance(t,c)<TOWN_RADIUS+9));
          if(town&&canUse(g,'farming')&&state.food.filter(f=>!f.water&&distance(f,town)<6).length<10){
            for(let i=0;i<8;i++){
              const a=rng()*Math.PI*2, r=2+rng()*4, x=town.x+Math.cos(a)*r, z=town.z+Math.sin(a)*r;
              if(land.walkable(x,z)&&state.food.every(f=>Math.hypot(f.x-x,f.z-z)>.9)){options.push({action:'sow',score:.3+g.intelligence*.25-c.hunger*.2,target:{x,z}});break;}
            }
          }
        }
        // 集落の暮らし（段階9）：空腹なら蓄えを食べ、祭りに加わり、ほかの集落を訪ねる。
        const own=homeTown(c);
        // 柵の内側に取り残されたほかの種族の動物は、柵の外へ出ていく。
        const trapped=!g.fins&&!pen?towns.find(t=>t.abandoned===undefined&&(t.fence??0)>=1&&!kinship(t.species,c.species)&&distance(c,t)<FENCE_RADIUS):undefined;
        if(trapped){
          const a=Math.atan2(c.z-trapped.z,c.x-trapped.x), out={x:trapped.x+Math.cos(a)*(FENCE_RADIUS+1.5),z:trapped.z+Math.sin(a)*(FENCE_RADIUS+1.5)};
          if(passable(g,out.x,out.z))options.push({action:'walk',score:1.3,target:out});
        }
        const herdable=human&&adult&&own&&(own.fence??0)>=1&&(own.store??0)>.15&&
          state.elapsed-(own.husbandryAt??-100)>35&&!danger;
        if(herdable){
          const countsByKind={pig:0,chicken:0,cow:0};
          for(const animal of state.creatures){
            const kind=livestockKind(animal);
            if(kind&&animal.pen===own.id&&animal.health>0)countsByKind[kind]++;
          }
          const stock=nearest(c,state.creatures.filter(animal=>{
            const kind=livestockKind(animal);
            return kind&&countsByKind[kind]<HERD_LIMIT&&animal.pen===undefined&&animal.health>.5&&!animal.flying&&
              distance(c,animal)<13&&distance(own,animal)<16&&penSpot(own,animal)&&
              (kind==='pig'||countsByKind[kind]>0||animal.id%2===0);
          }));
          if(stock)options.push({action:'herd',score:.96-distance(c,stock)*.025,target:stock,peer:stock.id});
        }
        if(pen){
          const spot=penSpot(pen,c);
          if(spot&&distance(c,pen)>4.8)options.push({action:'pen',score:2,target:spot});
          for(let i=options.length-1;i>0;i--){
            if(distance(options[i].target,pen)>FENCE_RADIUS-.6)options.splice(i,1);
          }
          if(spot&&distance(options[0].target,pen)>FENCE_RADIUS-.6)options[0].target=spot;
        }
        // リーダーの指示（段階12）：集落の大人は、指示された仕事を優先する。
        const order=own?.order&&state.elapsed<own.order.until&&adult&&usesTools(c)&&c.hunger<.5&&c.thirst<.55&&c.fatigue<.65?own.order:undefined;
        if(order&&own){
          if(order.kind==='hunt'&&!human){
            const quarry=state.creatures.find(p=>p.id===order.target&&p.health>0);
            if(quarry&&quarry.species!==c.species)options.push({action:'hunt',score:.8+(armed(c)?.15:0)-distance(c,quarry)*.01,target:quarry,peer:quarry.id});
          }else if(order.kind==='fish'&&order.spot&&canUse(g,'fishing')){
            const a=rng()*Math.PI*2, spot={x:order.spot.x+Math.cos(a)*.7,z:order.spot.z+Math.sin(a)*.7};
            options.push({action:'fish',score:.76,target:passable(g,spot.x,spot.z)?spot:order.spot});
          }else if(order.kind==='build'){
            const site=nearest(c,state.nests.filter(n=>n.vacantAt===undefined&&n.species===c.species&&(n.level??1)<2&&distance(n,own)<TOWN_RADIUS&&roomForHouse(n)));
            if(site)options.push({action:'build',score:.76,target:site});
          }else if(order.kind==='house'){
            const hut=state.nests.find(n=>n.id===order.target&&n.level===2);
            if(hut)options.push({action:'build',score:.76,target:hut});
          }else if(order.kind==='farm'&&fieldWork(own)&&canUse(g,'field')){
            options.push({action:'farm',score:.76,target:fieldSpot(own,c)});
          }else if(order.kind==='castle'&&own.castle&&own.castle.progress<1&&canUse(g,'castle')){
            // 城のまわりの、歩いて行ける場所で働く。
            for(let i=0;i<10;i++){
              const a=c.id*2.1+i*.63+rng()*.3, r=CASTLE_RADIUS+.55+(i>5?.6:0), x=own.castle.x+Math.cos(a)*r, z=own.castle.z+Math.sin(a)*r;
              if(passable(g,x,z)&&reachable({x,z})){options.push({action:'castle',score:.78,target:{x,z}});break;}
            }
          }else if(order.kind==='fence'&&(own.fence??0)<1){
            for(let i=0;i<6;i++){
              const a=c.id*2.4+i*1.1+rng()*.5, x=own.x+Math.cos(a)*FENCE_RADIUS, z=own.z+Math.sin(a)*FENCE_RADIUS;
              if(passable(g,x,z)){options.push({action:'fence',score:.76,target:{x,z}});break;}
            }
          }
        }
        if(human&&own?.order?.party?.includes(c.id)&&huntFit(c)&&!danger){
          const expedition=own.order;
          const quarry=state.creatures.find(p=>p.id===expedition.target&&p.health>0&&!predator(p)&&p.pen===undefined);
          if(quarry&&expedition.launched){
            options.push({action:'hunt',score:1.46,target:quarry,peer:quarry.id});
          }else if(quarry){
            const angle=(expedition.party?.indexOf(c.id)??0)*2.399;
            const spot={x:own.x+Math.cos(angle)*2.6,z:own.z+Math.sin(angle)*2.6};
            options.push({action:'rally',score:1.45,target:passable(g,spot.x,spot.z)?spot:own});
          }
        }
        // 資材集め（段階13）：運んでいる資材は集落の中心のそばへ届け、足りない資材は木・岩・草むらへとりに行く。
        if(own&&c.load!==undefined){
          const a=({wood:0,stone:2.1,straw:4.2} as Record<Material,number>)[c.load]+own.id, pile={x:own.x+Math.cos(a)*2.2,z:own.z+Math.sin(a)*2.2};
          options.push({action:'collect',score:.62+(order?.kind==='collect'?.2:0),target:passable(g,pile.x,pile.z)?pile:own});
        }else if(own&&adult&&usesTools(c)&&c.hunger<.65&&c.thirst<.65&&c.fatigue<.7){
          const kind=lacking(own);
          const source=kind?sourceOf(kind,own,c):undefined;
          if(kind&&source){
            const a=rng()*Math.PI*2, r=kind==='wood'?1:(.6+((source as {radius?:number}).radius??0)), spot={x:source.x+Math.cos(a)*r,z:source.z+Math.sin(a)*r};
            options.push({action:'collect',score:(order?.kind==='collect'?.78:.26+g.intelligence*.12)-distance(c,source)*.008,target:passable(g,spot.x,spot.z)?spot:source});
          }
        }
        // 畑（文明人から）：指示がなくても、実った作物の収穫や、耕す・植える仕事をする。
        if(own&&own.field&&adult&&canUse(g,'field')&&usesTools(c)&&c.hunger<.75&&c.fatigue<.7){
          const work=fieldWork(own);
          if(work)options.push({action:'farm',score:(work==='harvest'?.5+c.hunger*.4:.3+g.intelligence*.15)-distance(c,own.field)*.01,target:fieldSpot(own,c)});
        }
        if(own&&(own.store??0)>.08&&c.hunger>.5){
          // 蓄えは集落の火のまわりで食べる（真ん中は混み合うので、少し離れた場所へ）。
          const a=rng()*Math.PI*2, spot={x:own.x+Math.cos(a)*1.5,z:own.z+Math.sin(a)*1.5};
          options.push({action:'eat',score:c.hunger*1.5-distance(c,own)*.02,target:passable(g,spot.x,spot.z)?spot:own});
        }
        if(own&&own.festival!==undefined&&adult&&canUse(g,'trade')&&c.hunger<.6&&c.thirst<.6&&c.fatigue<.7){
          const a=rng()*Math.PI*2, r=1.5+rng()*.8, x=own.x+Math.cos(a)*r, z=own.z+Math.sin(a)*r;
          if(passable(g,x,z))options.push({action:'celebrate',score:.62+g.social*.3,target:{x,z}});
        }
        const destination=c.visit!==undefined?towns.find(t=>t.id===c.visit&&t.abandoned===undefined):undefined;
        if(destination)options.push({action:'visit',score:.62,target:destination});
        else if(own&&adult&&usesTools(c)&&canUse(g,'trade')&&!visiting.has(c.species)&&state.elapsed-(own.sent??-1e9)>600&&c.hunger<.45&&c.thirst<.5&&c.fatigue<.5){
          const others=towns.filter(t=>t!==own&&t.abandoned===undefined&&distance(t,own)<36);
          const gift=(own.store??0)>.3, raider=g.diet!=='plant'&&((own.store??0)<.15||g.aggression>.7);
          const host=gift?others[Math.floor(rng()*others.length)]:raider?others.find(t=>tie(own,t)<.1&&(t.store??0)>.2&&t.species!==c.species):undefined;
          if(host&&rng()<.2)options.push({action:'visit',score:.24+g.social*.18+g.curiosity*.14+(raider?g.aggression*.25:0),target:host,peer:undefined});
        }
        // 洞穴（段階10）：掘れる個体は、寒さ暑さがこたえるときや、種族にまだ洞穴が少ないときに丘の斜面を掘る。
        if(adult&&digger(c)&&c.hunger<.5&&c.thirst<.6&&c.fatigue<.6){
          const dig=nearest(c,state.caves!.filter(v=>v.species===c.species&&v.progress<1&&distance(v,c)<12));
          if(dig)options.push({action:'dig',score:.18+g.strength*.15+strain*.2-c.hunger*.3,target:dig});
          else if(state.caves!.length<MAX_CAVES&&state.caves!.filter(v=>v.species===c.species).length<2&&(strain>.15||rng()<.04)){
            const site=caveSite(c);
            if(site)options.push({action:'dig',score:.16+g.strength*.15+strain*.25-c.hunger*.3,target:site,site});
          }
        }
        // 焼いて食べる（段階10）：武器で仕留めた獲物の肉は、集落のたき火で焼く。集落がなければその場で食べる。
        if(c.meat){
          const fire=homeTown(c);
          if(fire){
            const a=rng()*Math.PI*2, x=fire.x+Math.cos(a)*1.1, z=fire.z+Math.sin(a)*1.1;
            options.push({action:'cook',score:.95,target:passable(g,x,z)?{x,z}:fire});
          }else{c.hunger=limit(c.hunger-c.meat);c.meat=undefined;}
        }
        if(mate)options.push({action:'court',score:c.fertility*1.15+g.social*.12-distance(c,mate)*.02-c.hunger*.3,target:mate,peer:mate.id});
        // 木登り：登れる個体は、危険が迫ると近くの木に逃げ、眠るときも木の上を選ぶことがある。
        const roost=canClimb(g)&&c.perch===undefined&&!c.flying?nearest(c,standingTrees().filter(t=>distance(c,t)<6&&reachable(t)&&!fenceStops(c,t.x,t.z))):undefined;
        // 猿のなかまは、お腹がすくと実のなった木に登って木の実を食べる。
        const orchard=!human&&canClimb(g)&&g.diet!=='meat'&&c.perch===undefined&&!c.flying&&c.hunger>.28?
          nearest(c,standingTrees().filter(t=>(t.fruit??0)>=1&&distance(c,t)<14&&reachable(t)&&!fenceStops(c,t.x,t.z))):undefined;
        if(orchard)options.push({action:'climb',score:c.hunger*1.6+.08-distance(c,orchard)*.012,target:orchard});
        if(roost&&danger&&distance(c,danger)<7&&!human)options.push({action:'climb',score:1.15+c.stress,target:roost});
        else if(roost&&!human&&c.fatigue>.45)options.push({action:'climb',score:c.fatigue*1.23+(c.nocturnal?daylight:1-daylight)*.22+.04,target:roost});
        if(danger&&distance(c,danger)<7){
          const a=Math.atan2(c.z-danger.z,c.x-danger.x);
          options.push({action:'flee',score:(human?2.15:1.08)+c.stress,target:{x:c.x+Math.cos(a)*6,z:c.z+Math.sin(a)*6}});
          c.memory.danger={x:danger.x,z:danger.z};
          if(human&&threat===danger){
            const rocks=land.features.filter(f=>f.type==='rock');
            const cover=nearest(c,[...standingTrees(),...rocks].filter(p=>distance(c,p)<4.5&&
              distance(threat,p)>.7&&distance(threat,p)<9));
            if(cover){
              const away=Math.atan2(cover.z-threat.z,cover.x-threat.x);
              for(const offset of [1.4,1.9,2.4]){
                const spot={x:cover.x+Math.cos(away)*offset,z:cover.z+Math.sin(away)*offset};
                if(distance(threat,spot)>distance(threat,c)&&passable(g,spot.x,spot.z)&&reachable(spot)&&!fenceStops(c,spot.x,spot.z)){
                  options.push({action:'hide',score:(human?2.38:1.28)+c.stress+(adult?0:.13)-distance(c,spot)*.035,target:spot});
                  break;
                }
              }
            }
          }
        }
        if(human&&c.hidden&&c.stress>.24&&c.hunger<.75&&c.thirst<.75){
          options.push({action:'hide',score:.88,target:c.target});
        }
        if(human&&adult&&!c.gesture){
          const child=state.creatures.find(p=>p.health>0&&p.parents.includes(c.id)&&!isAdult(p)&&
            (p.action==='flee'||p.action==='hide')&&distance(p,c)<2.5);
          if(child)c.gesture={kind:'warning',until:state.elapsed+3};
        }
        // ---- 生命の脳（PROJECT LIVING WORLD Phase 2）：欲求の競合・性格・何もしない時間・子を守る ----
        const temper=temperament(g,c.temper);
        const predators=state.creatures.filter(p=>p!==c&&p.health>0&&p.species!==c.species&&!p.flying&&
          (p.genes.diet==='meat'||p.action==='hunt')&&bodySize(p.genes)>bodySize(g)*.7&&distance(p,c)<9&&perceives(c,p));
        const nearestDanger=nearest(c,predators);
        const threatLevel=Math.max(threat?Math.max(0,1-distance(c,threat)/8):0,nearestDanger?Math.max(0,1-distance(c,nearestDanger)/9)*.7:0);
        const children=state.creatures.filter(p=>p.health>0&&p.parents.includes(c.id)&&!isAdult(p)&&distance(p,c)<12);
        const endangered=children.find(ch=>state.creatures.some(p=>p.species!==c.species&&p.health>0&&!p.flying&&(p.action==='hunt'&&p.peer===ch.id&&distance(p,ch)<8||p.genes.diet==='meat'&&distance(p,ch)<2.5)));
        const strainNow=climateStress(g,env.temperature);
        const d=feel(c,temper,{threat:threatLevel,kinNear:kin.length,homeNear:!!(occupied&&distance(occupied,c)<5),childrenNear:children.length,
          childInDanger:!!endangered,young:Math.min(1,c.age/(lifeOf(g)*MATURITY)),cold:env.temperature<12?strainNow:0,heat:env.temperature>26?strainNow:0,ownsNest:!!occupied});
        // 子が危ないときは、疲れていても子のそばへ駆けつける。
        if(endangered&&adult)options.push({action:'guard',score:1.05+d.parenting*.4,target:endangered,peer:endangered.id});
        // 何もしない時間：満ち足りて安心しているとき、日なた・木陰・仲間のそば・その場で休む。
        if(adult||c.age>lifeOf(g)*MATURITY*.6){
          const kind=leisureKind(d,daylight);
          let spot:Point={x:c.x,z:c.z};
          if(kind==='shade'){const tree=nearest(c,standingTrees().filter(tr=>distance(tr,c)<10&&reachable(tr)));if(tree){const a=c.id*1.3;spot={x:tree.x+Math.cos(a)*1.1,z:tree.z+Math.sin(a)*1.1};}}
          else if(kind==='bask'){for(let i=0;i<6;i++){const a=rng()*Math.PI*2,r=1+rng()*3,x=c.x+Math.cos(a)*r,z=c.z+Math.sin(a)*r;if(passable(g,x,z)&&standingTrees().every(tr=>Math.hypot(tr.x-x,tr.z-z)>2.5)){spot={x,z};break;}}}
          else if(kind==='company'){const best=closest(c.bonds,id=>kin.some(p=>p.id===id));const pal=(best?kin.find(p=>p.id===best.id):undefined)??nearest(c,kin.filter(p=>!p.moving));if(pal){const a=rng()*Math.PI*2;spot={x:pal.x+Math.cos(a)*1.2,z:pal.z+Math.sin(a)*1.2};}}
          if(!passable(g,spot.x,spot.z))spot={x:c.x,z:c.z};
          options.push({action:'rest',score:leisureScore(d,daylight),target:spot});
          c.leisure=kind;
        }
        // 警戒（Phase 4）：まだ遠い捕食者に気づいたら、まず立ち止まって様子を見る。近づいてくれば逃げる。
        // 同じ相手を見続けるうちに慣れる（一度様子を見たら、しばらくは見張らない）。
        if(nearestDanger&&!threat&&distance(c,nearestDanger)>5&&nearestDanger.action!=='hunt'&&(c.action==='watch'?state.elapsed-(c.since??0)<3:state.elapsed-(c.watched??-1e9)>40)){
          options.push({action:'watch',score:.35+d.fear*.5,target:{x:c.x,z:c.z}});
        }
        if(c.action==='watch')c.watched=state.elapsed;
        // 縄張りの見回り（Phase 4）：気の強い大人は、巣のまわりをときどき歩いて確かめる。
        if(adult&&occupied&&d.territory>.45&&!d.fear){
          const a=state.elapsed*.05+c.id, x=occupied.x+Math.cos(a)*5, z=occupied.z+Math.sin(a)*5;
          if(passable(g,x,z)&&reachable({x,z}))options.push({action:'patrol',score:.16+d.territory*.22,target:{x,z}});
        }
        // 群れ（Phase 4）：仲間を好む種は、群れの年長の個体の行き先についていく（少しずつずらして、ぴったりそろわない）。
        if(g.social>.55&&kin.length>=2&&!d.fear){
          const elder=kin.filter(p=>isAdult(p)&&p.age>c.age&&p.moving&&(p.action==='explore'||p.action==='patrol')).sort((a,b)=>b.age-a.age)[0];
          if(elder){const a=c.id*2.399, r=1.4+(c.id%3)*.6, x=elder.target.x+Math.cos(a)*r, z=elder.target.z+Math.sin(a)*r;
            if(passable(g,x,z)&&reachable({x,z}))options.push({action:'explore',score:.22+g.social*.2+d.social*.15,target:{x,z}});}
        }
        // 関係（Phase 4）：嫌いな相手や怖い相手が近くにいれば離れる。人恋しいときは親しい相手のそばへ。
        const foe=nearest(c,state.creatures.filter(p=>p!==c&&p.health>0&&distance(p,c)<4&&avoids(bondWith(c.bonds,p.id))));
        if(foe){const a=Math.atan2(c.z-foe.z,c.x-foe.x), x=c.x+Math.cos(a)*4, z=c.z+Math.sin(a)*4;if(passable(g,x,z))options.push({action:'walk',score:.42+temper.caution*.2,target:{x,z}});}
        const friendBond=closest(c.bonds,id=>state.creatures.some(p=>p.id===id&&p.health>0));
        const friend=friendBond?state.creatures.find(p=>p.id===friendBond.id):undefined;
        if(friend&&distance(friend,c)>3&&distance(friend,c)<20&&d.social>.35){const a=c.id*1.7;options.push({action:'explore',score:.2+d.social*.3+friendBond!.affinity*.2,target:{x:friend.x+Math.cos(a)*1.3,z:friend.z+Math.sin(a)*1.3}});}
        weigh(options,d,temper,c.action,state.elapsed-(c.since??state.elapsed));
        // 行動の継続ボーナス。目的地に着く前や欲求が満たされる前に別の行動へ乗り換え続ける迷いを防ぐ。
        const need:Partial<Record<Action,number>>={eat:c.hunger,drink:c.thirst,sleep:c.fatigue,court:c.fertility,hunt:c.hunger,build:.5,visit:.5,dig:.2,cook:.5,relocate:.25,fish:.5,fence:.5,gather:.25,provision:.25,pantry:c.hunger};
        for(const o of options)if(o.action===c.action&&(need[o.action]??0)>.12)o.score+=.32;
        // 柵で囲まれたほかの種族の集落の中は、目的地に選ばない（中に取り残されたときに外へ出る行き先は除く）。
        if(!trapped)for(let i=options.length-1;i>0;i--)if(foreignFence(c,options[i].target.x,options[i].target.z))options.splice(i,1);
        // 水の中だけで暮らす生き物は、陸の目的地（陸の草・巣・陸の獲物など）を選ばない。
        if(waterOnly(g))for(let i=options.length-1;i>0;i--)if(!land.swimmable(options[i].target.x,options[i].target.z))options.splice(i,1);
        if(waterOnly(g)&&!land.swimmable(options[0].target.x,options[0].target.z))options[0].target={x:c.x,z:c.z};
        options.sort((a,b)=>b.score-a.score);
        const decision=options[0];
        if(decision.site){
          const v:Cave={id:state.nextCave=(state.nextCave??0)+1,species:c.species,x:decision.site.x,z:decision.site.z,yaw:decision.site.yaw,progress:0,strength:1};
          state.caves!.push(v);
        }
        // 訪問を始めるときは蓄えの一部を持っていく（贈り物）。別の行動に移ると訪問はやめる（持ち物は自分で食べる）。
        if(decision.action==='visit'&&c.visit===undefined){
          const own=homeTown(c), host=towns.find(t=>t.x===decision.target.x&&t.z===decision.target.z);
          if(host){c.visit=host.id;if(own)own.sent=state.elapsed;if(own&&(own.store??0)>.3){c.carry=Math.min(.2,own.store??0);own.store=limit((own.store??0)-c.carry);}}
        }else if(decision.action!=='visit'&&c.visit!==undefined){
          c.hunger=limit(c.hunger-(c.carry??0)*.5);c.visit=undefined;c.carry=undefined;
        }
        c.movingNest=decision.action==='relocate'?occupied?.id:undefined;
        if(c.action!==decision.action){
          c.since=state.elapsed;
          // 警戒の伝わり（Phase 3）：逃げ出す仲間に気づいた個体は身構え、危険のあった場所を覚える。
          const danger=(threat??nearestDanger) as Creature|undefined;
          if(decision.action==='flee'&&danger)for(const kin of state.creatures)if(kin!==c&&kin.species===c.species&&distance(kin,c)<profileOf(kin).hearing&&perceives(kin,c)){
            kin.stress=limit(kin.stress+.22);kin.rethink=Math.min(kin.rethink,.3);rememberSite(kin.memory,'riskSites',danger,.4,state.elapsed);
          }
        }
        // 親から学ぶ（Phase 3）：親についていく子は、親の覚えている水場と食べ物の場所を少しずつ覚える。
        if(decision.action==='follow'&&parent&&distance(parent,c)<4){
          if(parent.memory.water&&!c.memory.water)c.memory.water={...parent.memory.water};
          const site=parent.memory.foodSites?.[0];if(site&&site.value>0)rememberSite(c.memory,'foodSites',site,site.value*.5,state.elapsed);
        }
        c.action=decision.action;
        // 行動の理由：この判断に使った欲求から言葉にする。
        c.why=reasonFor(decision.action,d,{leisure:c.leisure,threatName:decision.action==='flee'||decision.action==='hide'?state.species.find(s=>s.id===((threat??nearestDanger) as Creature|undefined)?.species)?.name:undefined,order:(()=>{const k=homeTown(c)?.order?.kind;const fits=k&&(k===decision.action||k==='house'&&decision.action==='build');return fits?orderNames[k!]:undefined;})()});
        if(c.action!=='hide')c.hidden=undefined;
        c.plantTarget=decision.plantTarget;
        c.target={x:decision.target.x,z:decision.target.z};
        c.peer=decision.peer;
        c.rethink=c.action==='flee'?.75:2.2+rng()*2.2;
        c.best=undefined;
        // 飛べる個体は、遠くへ行くときと逃げるときに飛び立つ。
        if(canFly(g)&&(distance(c,c.target)>4||c.action==='flee'))c.flying=true;
        // 遠くの目的地へは経路探索で道筋を求める（湖や林を回り込む）。
        c.path=undefined;
        if(!decision.peer&&!c.flying&&distance(c,c.target)>3.5&&c.action!=='flee'){
          const route=findPath(grid(g),c,c.target);
          if(route&&route.length>1)c.path=route;
        }
      }
      if(human&&c.action==='hunt'){
        const expedition=homeTown(c)?.order;
        if(!expedition?.launched||expedition.target!==c.peer||!expedition.party?.includes(c.id)){
          c.action='walk';c.rethink=0;c.peer=undefined;c.target={x:c.x,z:c.z};
        }
      }
      const peer=state.creatures.find(p=>p.id===c.peer&&p.health>0&&(c.action!=='hunt'||!p.hidden&&p.pen===undefined));
      // 狩りの段階（Phase 4）：遠くの獲物には忍び寄り、近づくか気づかれたら全力で追う。追い続けても届かなければ諦めて休む。
      if(c.action==='hunt'&&peer&&!human){
        const fleeing=peer.action==='flee'||peer.action==='hide';
        const next=distance(c,peer)>6&&!fleeing?'stalk':'chase';
        if(next==='chase'&&c.huntPhase!=='chase')c.chaseFrom=state.elapsed;
        c.huntPhase=next;
        const stamina=12+g.strength*10-c.fatigue*6;
        // 追いかけが長すぎるか、狩りを始めてからずっと届かなければ諦める。
        if(next==='chase'&&state.elapsed-(c.chaseFrom??state.elapsed)>stamina||state.elapsed-(c.since??state.elapsed)>stamina*3.5){
          c.huntRest=state.elapsed+25;c.huntPhase=undefined;c.rethink=0;c.fatigue=limit(c.fatigue+.08);
          learnTemper(c,{bold:-.004});
        }
      }else if(c.action!=='hunt')c.huntPhase=undefined;
      if(peer)c.target={x:peer.x,z:peer.z};
      else if(c.peer!==undefined&&(c.action==='hunt'||c.action==='court'||c.action==='play'||c.action==='follow'||c.action==='guard'||c.action==='contest'))c.rethink=0;
      // 木の上：その木が立っている限りとどまり、疲れていれば眠る。危険が去り、休めたか、飢えや渇きが強くなれば降りる。
      let perched=false;
      if(c.perch!==undefined){
        const tree=standingTrees().find(t=>t.id===c.perch);
        if(!tree)descend(c);
        else{
          perched=true;c.x=tree.x;c.z=tree.z;c.target={x:c.x,z:c.z};c.flying=false;
          const hunted=state.creatures.some(p=>p.genes.diet!=='plant'&&p.action==='hunt'&&distance(p,c)<8);
          // 木の実があれば食べる（1つでお腹が0.35ほど満ちる）。
          const picking=g.diet!=='meat'&&(tree.fruit??0)>=.3&&c.hunger>.06;
          if(picking){
            c.action='eat';const bite=Math.min(dt*.12,c.hunger);c.hunger=limit(c.hunger-bite);tree.fruit=Math.max(0,(tree.fruit??0)-bite/.35);
          }else if(c.fatigue>.15){c.action='sleep';c.fatigue=limit(c.fatigue-dt*.14);}else c.action='climb';
          c.stress=limit(c.stress-dt*.1);
          if(!hunted&&!picking&&(c.fatigue<.12||c.hunger>.6||c.thirst>.6)&&descend(c,tree))perched=false;
        }
      }
      const gap=distance(c,c.target);
      const reach=c.action==='contest'?1.26:c.action==='hunt'?1.12:c.action==='play'||c.action==='court'||c.action==='follow'||c.action==='guard'?1.6:c.action==='climb'?.45+bodyRadius(g)+.3:c.action==='visit'?1.6:c.action==='gather'||c.action==='provision'||c.action==='pantry'?1.15:.58;
      c.moving=false;
      const wasSpeed=c.velocity??0;
      let arrived=gap<=reach+.02;
      if(!arrived){
        const pace=(adult?1:.85)*(elder?.8:1);
        // 体型による速さ：2本脚は少し遅い。ヒレを持つ個体は水中で速く、陸で遅い。
        const body=(g.legs===2&&!swimming?.88:1)*efficiency*(1-(c.sick??0)*.4);
        const speed=g.speed*pace*body*(c.flying?1.6:1)*(c.action==='hunt'?(c.huntPhase==='stalk'?.55:2.75):c.action==='flee'||c.action==='hide'||c.action==='guard'?2.12:c.action==='play'||c.action==='court'||c.action==='follow'?1.55:1.18);
        // 経路があれば、次の経由地点へ向かう。
        while(c.path&&c.path.length>1&&distance(c,c.path[0])<.45){c.path.shift();c.best=undefined;}
        const waypoint=c.path&&c.path.length>1?c.path[0]:undefined;
        const aim=waypoint??c.target;
        const direction=Math.atan2(aim.x-c.x,aim.z-c.z);
        // 飛んでいる個体は、島の上ならどこでも通れる（水・木・ほかの個体を越える）。
        const free=c.flying?(x:number,z:number)=>land.inside(x,z):
          (x:number,z:number)=>passable(g,x,z)&&!fenceStops(c,x,z)&&state.creatures.every(p=>p===c||p.health<=0||p.flying||p.perch!==undefined||Math.hypot(p.x-x,p.z-z)>(bodyRadius(g)+bodyRadius(p.genes)));
        const stride=waypoint?Math.min(dt*speed,distance(c,waypoint)):Math.min(dt*speed,gap-reach);
        // 目的地の目前で正面がふさがっている場合は、その場を目的地とみなす。
        // 以前は横へ微小に動き続け、到着扱いにならず食事や飲水が始まらなかった。
        const blocked=!free(c.x+Math.sin(direction)*stride,c.z+Math.cos(direction)*stride);
        const settle=c.action==='eat'||c.action==='drink'||c.action==='sleep'||c.action==='build'||c.action==='sow'||c.action==='climb'||c.action==='celebrate'||c.action==='dig'||c.action==='cook'||c.action==='fish'||c.action==='farm'||c.action==='castle'||c.action==='collect'||c.action==='rest'||c.action==='watch'||c.action==='scavenge'||c.action==='fence'?.75:c.action==='visit'?1.6:c.action==='hunt'||c.action==='court'||c.action==='contest'?.45:0;
        if(blocked&&!waypoint&&gap<reach+settle)arrived=true;
        else{
          // 後ろ向きの候補は入れない（前進と後退を細かく繰り返して震えるため）。
          // 抜けられない場合は下の「3秒近づけない」処理で回り道をする。
          const side=c.side??1;
          // 自然な移動（PROJECT LIVING WORLD Phase 1）：通れる方向を選んだら、向きは旋回の速さの上限つきで、
          // 速さは加速度の上限つきで変える。急な方向転換では速さを落とし、目的地の手前でゆるめる。
          const urgent=c.action==='flee'||c.action==='hide'||c.action==='hunt';
          const radius=bodyRadius(g);
          for(const offset of [0,.6*side,-.6*side,1.2*side,-1.2*side,1.8*side,-1.8*side]){
            const angle=direction+offset, step=offset===0?stride:Math.min(dt*speed*.7,gap);
            if(!free(c.x+Math.sin(angle)*step,c.z+Math.cos(angle)*step))continue;
            const turning=angleDelta(c.angle,angle);
            const v=nextSpeed(c.velocity??0,speed*(offset===0?1:.7),turning,waypoint?distance(c,waypoint)+1.5:gap-reach,dt,acceleration(radius,urgent));
            // 目的地が旋回の半径より近いときは、回り込み続けないよう急に向きを変えられる。
            const near=waypoint?distance(c,waypoint):gap;
            const heading=turnToward(c.angle,angle,Math.max(turnRate(radius,urgent,!!c.flying),(c.velocity??0)/Math.max(.3,near)*1.3),dt);
            const move=Math.min(v*dt,step);
            // 向きを変えている途中の向きに進めるならそちらへ、ふさがっていれば選んだ方向へ進む（めり込まないように）。
            const hx=c.x+Math.sin(heading)*move, hz=c.z+Math.cos(heading)*move;
            const ax=c.x+Math.sin(angle)*move, az=c.z+Math.cos(angle)*move;
            let moved=true;
            if(free(hx,hz)){c.x=hx;c.z=hz;}
            else if(free(ax,az)){c.x=ax;c.z=az;}
            else moved=false;
            c.angle=heading;c.velocity=moved?v:v*.5;c.moving=moved&&move>1e-4;if(offset)c.side=Math.sign(offset);
            break;
          }
        }
        // 3秒近づけない（行き止まりで往復している場合を含む）なら、その目的地を届かない場所として覚え、
        // 近くの通れる場所へ回り道してから考え直す。
        const now=distance(c,aim);
        // まったく動けない（四方を仲間にふさがれている）ときは、早めに回り道へ切り替える。
        // 加速中や曲がっている途中（Phase 1）はゆっくり近づくので、速さに応じて「近づけない」時間の進みをゆるめる。
        if(c.best===undefined||now<c.best-.3){c.best=now;c.stuck=0;}else c.stuck=(c.stuck??0)+dt*(c.moving?Math.max(.35,Math.min(1,(c.velocity??0)/Math.max(.2,speed))):3);
        if(c.stuck>3){
          if(c.action==='eat'||c.action==='drink'||c.action==='sleep'||c.action==='relocate'){
            c.memory.avoid=[...avoid(c),{x:c.target.x,z:c.target.z}].slice(-6);
            if(c.action==='sleep')c.memory.bed=undefined;
          }
          for(let i=0;i<20;i++){
            const a=rng()*Math.PI*2, r=1.5+rng()*3.5, x=c.x+Math.cos(a)*r, z=c.z+Math.sin(a)*r;
            if(passable(g,x,z)){c.action='walk';c.since=state.elapsed;c.why='行き止まりを避けて回り道';c.target={x,z};c.peer=undefined;c.path=undefined;c.rethink=1.6+rng();break;}
          }
          c.stuck=0;c.best=undefined;
        }
      }else{c.stuck=0;c.best=undefined;}
      // 止まった（着いた・ふさがれた）ときは、急には止まらず減速する（次に動き出すときはゆっくり加速する）。
      if(!c.moving)c.velocity=Math.max(0,wasSpeed-acceleration(bodyRadius(g),false).down*dt);
      // 足跡（Phase 7）：歩いた場所は踏み固められ、よく通る場所が獣道になる。
      else if(!c.flying&&state.traces&&!inWater(c))tread(state.traces,c,bodySize(g),dt);
      // 糞（Phase 6）：草や実を食べた生き物は、ときどき休む場所に糞を落とす。土が肥え、運ばれた種が芽を出すことがある。
      if(!c.moving&&g.diet!=='meat'&&!c.flying&&state.traces&&c.memory.food&&rng()<dt/240){
        enrich(state.traces,c,.06);
        if(rng()<.35&&state.food.filter(f=>!f.water).length<plantCap-2&&land.walkable(c.x,c.z)&&state.food.every(f=>Math.hypot(f.x-c.x,f.z-c.z)>.9))
          state.food.push({x:c.x,z:c.z,amount:.08,age:0,bare:0});
      }
      // 飛んでいる個体は、着いた場所に降りられるときだけ着地する。降りられなければ近くの降りられる場所へ向かう。
      if(arrived&&c.flying&&!perched){
        // 柵で囲まれたほかの種族の集落の中には降りない。
        if(passable(g,c.x,c.z)&&!foreignFence(c,c.x,c.z)&&state.creatures.every(p=>p===c||p.flying||p.perch!==undefined||Math.hypot(p.x-c.x,p.z-c.z)>(bodyRadius(g)+bodyRadius(p.genes))))c.flying=false;
        else{
          arrived=false;
          for(let i=0;i<16;i++){const a=rng()*Math.PI*2, r=.6+rng()*(i<8?2.5:FENCE_RADIUS*2), x=c.x+Math.cos(a)*r, z=c.z+Math.sin(a)*r;if(passable(g,x,z)&&!foreignFence(c,x,z)){c.target={x,z};break;}}
        }
      }
      if(arrived)c.path=undefined;
      if(perched){
        /* 木の上 */
      }else if(!arrived){
        /* 移動中 */
      }else if(c.action==='climb'){
        // 柵の内側の木には、外のほかの種族は登れない（木を伝って柵を越えないように）。
        const tree=nearest(c,standingTrees().filter(t=>distance(t,c)<reach+.9&&!fenceStops(c,t.x,t.z)));
        if(tree){c.perch=tree.id;c.x=tree.x;c.z=tree.z;c.flying=false;}
        else c.rethink=0;
      }else if(c.action==='hide'){
        if(gap<.65){
          c.hidden=true;
          c.stress=limit(c.stress-dt*.15);
        }else c.rethink=0;
      }else if(c.action==='relocate'){
        settleNewNest(c);c.movingNest=undefined;c.rethink=0;
      }else if(c.action==='contest'&&peer){
        resolveContest(c,peer,dt);
        if(c.health<=0)continue;
      }else if(c.action==='sleep'){
        c.fatigue=limit(c.fatigue-dt*.14);c.memory.bed={x:c.x,z:c.z};
        const nest=state.nests.find(n=>(availableNest(n,c)||n.vacantAt===undefined&&n.species===c.species)&&distance(n,c)<1.6);
        if(nest?.vacantAt!==undefined&&isAdult(c))occupy(nest,c);
        else if(nest)nest.strength=1;
        // 家族：家のない大人は、大人の住人が二人未満の家に住みつく。大人が三人以上になった家からは、育った子が出ていく。
        const house=state.nests.find(n=>(n.level??1)>=2&&n.species===c.species&&n.vacantAt===undefined&&distance(n,c)<2.4);
        if(house&&isAdult(c)){
          if(c.home===undefined&&adultsIn(house.id)<2)c.home=house.id;
          else if(c.home!==undefined&&adultsIn(c.home)>2&&state.creatures.some(p=>p.home===c.home&&c.parents.includes(p.id)))c.home=undefined;
        }
      }else if(c.action==='drink'){
        c.thirst=limit(c.thirst-dt*.28);c.memory.water={x:c.x,z:c.z};
      }else if(c.action==='gather'){
        const source=state.food.find(f=>!f.water&&f.amount>.13&&distance(f,c.target)<.01&&distance(f,c)<1.4);
        const nest=nearest(c,state.nests.filter(n=>ownsNest(n)&&distance(c,n)<16&&
          (c.memory.avoid??[]).every(p=>distance(p,n)>1.2)));
        if(source&&nest&&!c.provisions&&forager){
          const amount=Math.min(MAX_CARRIED_FOOD,source.amount-.1);
          source.amount-=amount;
          c.provisions={amount,nest:nest.id};
          c.memory.food={x:source.x,z:source.z};
          rememberSite(c.memory,'foodSites',source,.55,state.elapsed);
        }else if(!source&&gap<1.4)rememberSite(c.memory,'foodSites',c.target,-.8,state.elapsed);
        c.rethink=0;
      }else if(c.action==='provision'){
        const load=c.provisions;
        const nest=load&&state.nests.find(n=>n.id===load.nest&&ownsNest(n)&&distance(c,n)<1.4);
        if(load&&nest){
          const children=state.creatures.filter(child=>child.health>0&&!isAdult(child)&&child.species===c.species&&
            child.genes.diet!=='meat'&&distance(child,nest)<CHILD_FEED_RADIUS).sort((a,b)=>b.hunger-a.hunger||a.id-b.id);
          for(const child of children)load.amount=feedFrom(child,load.amount,.3);
          load.amount=feedFrom(c,load.amount,.38);
          const deposited=Math.min(load.amount,MAX_NEST_FOOD-(nest.provisions??0));
          if(deposited>0)nest.provisions=(nest.provisions??0)+deposited;
          c.provisions=undefined;
        }
        c.rethink=0;
      }else if(c.action==='pantry'){
        const nest=state.nests.find(n=>ownsNest(n)&&distance(n,c.target)<.01&&distance(n,c)<1.4);
        if(nest?.provisions){
          const waitingChild=adult&&state.creatures.some(child=>child.health>0&&!isAdult(child)&&
            child.species===c.species&&child.genes.diet!=='meat'&&child.hunger>.45&&distance(child,nest)<CHILD_FEED_RADIUS);
          if(!waitingChild||c.hunger>.8){
            const ration=Math.min(nest.provisions,dt*.24*appetite);
            nest.provisions-=ration-feedFrom(c,ration,.28);
          }else c.rethink=0;
        }else c.rethink=0;
      }else if(c.action==='eat'){
        if(c.plantTarget&&gap<1.4&&!state.food.some(p=>p.amount>.02&&distance(p,c.target)<.01)){
          rememberSite(c.memory,'foodSites',c.target,-.8,state.elapsed);
          c.plantTarget=undefined;
        }
        // 手の届く範囲（1.4m）でいちばん実りの多い植物を食べる（食べ尽くされた株の前で待ち続けないように）。
        const f=state.food.filter(p=>p.amount>.02&&(g.fins||!p.water)&&distance(c,p)<Math.max(1.4,bodyRadius(g)+1)).reduce<Food|undefined>((m,p)=>!m||p.amount>m.amount?p:m,undefined);
        if(f){
          // 腕のある2本脚の個体は、食べ物を集めるのが速い。
          const bite=Math.min(f.amount,dt*.25*appetite*(g.arms?1.4:1)*(usesTools(c)?1.3:1)*(f.water?habitatEfficiency(g,true):1));f.amount-=bite;c.hunger=limit(c.hunger-bite/appetite);
          if(!c.memory.food||distance(c.memory.food,f)>.01||c.plantTarget){
            rememberSite(c.memory,'foodSites',f,.45,state.elapsed);
            if(distance(f,c.target)<.01)c.plantTarget=undefined;
          }
          c.memory.food={x:f.x,z:f.z};
          // 観察学習（Phase 3）：食べているところを見た仲間は、そこを食べ物の場所として少しだけ覚える。
          if(Math.floor(state.elapsed/2)!==Math.floor((state.elapsed-dt)/2))
            for(const kin of state.creatures)if(kin!==c&&kin.species===c.species&&distance(kin,c)<8&&perceives(kin,c))rememberSite(kin.memory,'foodSites',f,.25,state.elapsed);
        }else{
          // 集落の蓄えを食べる。
          const own=homeTown(c);
          if(own&&distance(c,own)<3.2&&(own.store??0)>0){const bite=Math.min(own.store??0,dt*.12,c.hunger);own.store=limit((own.store??0)-bite);c.hunger=limit(c.hunger-bite*1.6);}
          else c.rethink=Math.min(c.rethink,.3);
        }
      }else if(c.action==='dig'){
        const v=state.caves!.find(v=>v.species===c.species&&v.progress<1&&distance(v,c)<1.6);
        if(v){
          v.progress+=dt*.004*(.5+g.strength)*(usesTools(c)?1.4:1);v.strength=1;c.fatigue=limit(c.fatigue+dt*.008);
          if(v.progress>=1){
            v.progress=1;c.rethink=0;
            record({t:state.elapsed,type:'cave',id:v.id,generation:c.generation,species:c.species});
          }
        }else c.rethink=0;
      }else if(c.action==='cook'){
        if(!c.meat)c.rethink=0;
        else{
          c.roasting=(c.roasting??8)-dt;
          if(c.roasting<=0){
            // 焼いた肉は生より多くの滋養になり、病気も和らぐ。
            c.hunger=limit(c.hunger-c.meat*1.6);c.sick=c.sick?Math.max(0,c.sick-.3)||undefined:undefined;c.stress=limit(c.stress-.2);
            c.meat=undefined;c.roasting=undefined;c.rethink=0;
            const kind=speciesOf(c);
            if(kind&&kind.cooking===undefined){kind.cooking=state.elapsed;record({t:state.elapsed,type:'cooking',id:c.id,generation:c.generation,species:c.species});}
          }
        }
      }else if(c.action==='visit'){
        const host=towns.find(t=>t.id===c.visit);
        const own=towns.filter(t=>t.species===c.species&&t.abandoned===undefined&&t!==host).sort((a,b)=>distance(a,host??c)-distance(b,host??c))[0];
        if(host&&own){
          const before=tie(own,host);
          if(c.carry){
            // 交易：贈り物を届け、関係が深まる。風習が伝わることがある。
            host.store=limit((host.store??0)+c.carry);
            setTie(own,host,before+.25);own.trades=(own.trades??0)+1;host.trades=(host.trades??0)+1;
            if(!state.history.log.some(e=>e.type==='trade'&&((e.id===own.id&&e.other===host.id)||(e.id===host.id&&e.other===own.id))))
              record({t:state.elapsed,type:'trade',id:own.id,other:host.id,generation:c.generation,species:c.species});
            if(before<.6&&before+.25>=.6)record({t:state.elapsed,type:'friendship',id:own.id,other:host.id,generation:c.generation,species:c.species});
            own.motif=((own.motif??0)+((((host.motif??0)-(own.motif??0))%1+1.5)%1-.5)*.25+1)%1;
            if(host.custom&&host.custom!==own.custom&&rng()<.3){own.custom=host.custom;record({t:state.elapsed,type:'custom',id:own.id,other:host.id,generation:c.generation,species:c.species,custom:host.custom});}
          }else{
            // 略奪：蓄えを奪い、住人を脅かす。関係は悪くなる。
            const loot=Math.min(.3,host.store??0);host.store=limit((host.store??0)-loot);c.hunger=limit(c.hunger-loot);
            setTie(own,host,before-.4);
            for(const p of state.creatures)if(p.species===host.species&&distance(p,host)<7)p.stress=limit(p.stress+.3);
            record({t:state.elapsed,type:'raid',id:own.id,other:host.id,generation:c.generation,species:c.species});
          }
        }
        c.visit=undefined;c.carry=undefined;c.rethink=0;
      }else if(c.action==='celebrate'){
        c.stress=limit(c.stress-dt*.2);c.loneliness=limit(c.loneliness-dt*.3);
        const town=homeTown(c);
        if(!town||town.festival===undefined)c.rethink=0;
        else if(town.custom==='dance'){
          // 踊り：火の周りを少しずつ回る。
          const a=Math.atan2(c.z-town.z,c.x-town.x)+.5, r=Math.max(1.5,distance(c,town)), x=town.x+Math.cos(a)*r, z=town.z+Math.sin(a)*r;
          if(passable(g,x,z))c.target={x,z};
        }
      }else if(c.action==='herd'&&peer){
        const town=homeTown(c);
        const kind=livestockKind(peer);
        if(town&&kind&&(town.fence??0)>=1&&(town.store??0)>.12&&peer.pen===undefined&&
          state.elapsed-(town.husbandryAt??-100)>35&&penSpot(town,peer)&&
          state.creatures.filter(a=>a.pen===town.id&&livestockKind(a)===kind).length<HERD_LIMIT){
          if(kind==='pig'&&archetype(peer.genes.form)?.name==='イノシシ'){
            const genes=applyForm({...peer.genes},archetypeByName('ブタ'),.8);
            const key=speciesKey(genes);
            const existing=state.species.find(sp=>sp.key===key&&sp.extinct===undefined);
            const id=existing?.id??nextSpeciesId(archive);
            if(!existing)addSpecies({id,key,name:speciesName(id,seed),born:state.elapsed,ancestor:peer.species,peak:1},genes);
            peer.genes=genes;peer.species=id;
          }
          peer.pen=town.id;peer.rethink=0;town.husbandryAt=state.elapsed;
          record({t:state.elapsed,type:'livestock',id:town.id,generation:c.generation,species:c.species,livestock:kind});
        }
        c.rethink=0;
      }else if(c.action==='hunt'&&peer&&(!human||canStrikeTogether(c,peer))){

        c.hunger=limit(c.hunger-dt*.17);peer.stress=limit(peer.stress+dt*.42);
        peer.health=limit(peer.health-dt*.13*(.6+g.strength*.6)*(g.arms?1.3:1)*(usesTools(c)?1.3:1)*(armed(c)?1.6:1)/(.7+peer.genes.strength*.5));
        if(peer.health<=0){
          if(human)c.gesture={kind:'kill',until:state.elapsed+1.6};
          // 武器を持つ種族は、集落があれば肉を持ち帰って焼く。
          if(armed(c)&&homeTown(c)){c.hunger=limit(c.hunger-.12);c.meat=.45;c.rethink=0;}
          else c.hunger=limit(c.hunger-.35);
          record({t:state.elapsed,type:'death',id:peer.id,generation:peer.generation,cause:'predation'});
          moment(state.lineage??={},c.id,{t:state.elapsed,kind:'firstHunt'});
        }
      }else if(c.action==='build'&&state.nests.some(n=>n.species===c.species&&n.level===2&&homeTown(c)?.order?.kind==='house'&&homeTown(c)?.order?.target===n.id&&distance(n,c)<1.9)){
        // 大きな家（段階12）：リーダーの指示で、小屋を大きな家に建て替える。
        const own=homeTown(c)!, hut=state.nests.find(n=>n.id===own.order!.target)!;
        // 資材が足りなければ、指示を取り下げる（リーダーが資材集めを指示し直す）。
        if(hut.paid!==3&&!pay(own,COSTS.big)){own.order=undefined;c.rethink=0;}
        else{
          hut.paid=3;
          hut.progress=(hut.progress??0)+dt*.006*(.5+g.intelligence);hut.strength=1;c.fatigue=limit(c.fatigue+dt*.006);
          if(hut.progress>=1){
            hut.level=3;hut.progress=0;own.order=undefined;c.rethink=0;
            record({t:state.elapsed,type:'house',id:hut.id,generation:c.generation,species:c.species,other:own.id});
          }
        }
      }else if(c.action==='scavenge'){
        const meat=(state.carcasses??[]).find(k=>distance(k,c)<1.6&&k.amount>.02);
        if(meat){const bite=Math.min(meat.amount,dt*.12);meat.amount-=bite;c.hunger=limit(c.hunger-bite*1.6);if(c.hunger<.15)c.rethink=0;}
        else c.rethink=0;
      }else if(c.action==='rest'){
        // 何もしない時間：少しずつ疲れがとれ、気持ちが落ち着く。日なたは寒さを、木陰は暑さをやわらげる。
        c.fatigue=limit(c.fatigue-dt*.012);c.stress=limit(c.stress-dt*.04);
        if(state.creatures.some(p=>p!==c&&p.species===c.species&&distance(p,c)<2.5))c.loneliness=limit(c.loneliness-dt*.05);
      }else if(c.action==='collect'){
        const own=homeTown(c);
        if(!own){c.load=undefined;c.work=undefined;c.rethink=0;}
        else if(c.load!==undefined){
          // 集落の中心のそばに積む。木は1本で2つ分。
          if(distance(c,own)<3.6){own.stock??={};own.stock[c.load]=Math.min(20,stockOf(own,c.load)+(c.load==='wood'?2:1));c.load=undefined;c.rethink=0;}
          else c.rethink=0;
        }else{
          // 木を切る・岩を割る・草を刈る（約6秒）。切った木はなくなる。
          const tree=nearest(c,standingTrees().filter(tr=>distance(tr,c)<1.9));
          const rock=land.features.find(f=>f.type==='rock'&&Math.hypot(f.x-c.x,f.z-c.z)<f.radius+1.3);
          const grass=land.features.find(f=>(f.type==='grass'||f.type==='reed')&&Math.hypot(f.x-c.x,f.z-c.z)<1.4);
          const kind:Material|undefined=lacking(own)==='wood'&&tree?'wood':lacking(own)==='stone'&&rock?'stone':lacking(own)==='straw'&&grass?'straw':tree?'wood':rock?'stone':grass?'straw':undefined;
          if(!kind){c.work=undefined;c.rethink=0;}
          else{
            c.work=(c.work??0)+dt;c.fatigue=limit(c.fatigue+dt*.006);
            if(c.work>=6){c.work=undefined;c.load=kind;c.rethink=0;if(kind==='wood'&&tree)fell(tree);}
          }
        }
      }else if(c.action==='farm'){
        // 畑仕事：耕す → 植える → （育つのを待つ）→ 収穫して集落の蓄えにする。
        const own=homeTown(c), f=own?.field;
        if(!own||!f||Math.hypot(f.x-c.x,f.z-c.z)>FIELD_HALF+1.2){c.rethink=0;}
        else if(f.till<1&&standingTrees().some(tr=>Math.max(Math.abs(tr.x-f.x),Math.abs(tr.z-f.z))<FIELD_HALF+.4)){
          // 畑にする場所の木を切り倒してから耕す。
          const tr=nearest(c,standingTrees().filter(tr=>Math.max(Math.abs(tr.x-f.x),Math.abs(tr.z-f.z))<FIELD_HALF+.4))!;
          c.work=(c.work??0)+dt;
          if(c.work>=5){c.work=undefined;fell(tr);own.stock??={};own.stock.wood=stockOf(own,'wood')+2;}
        }else if(f.till<1){
          f.till=Math.min(1,f.till+dt*.009*(.5+g.strength));c.fatigue=limit(c.fatigue+dt*.006);
          if(f.till>=1){record({t:state.elapsed,type:'field',id:c.id,generation:c.generation,species:c.species,other:own.id});c.rethink=0;}
        }else if(f.crop<=0){f.crop=.02;c.rethink=0;}
        else if(f.crop>=1){
          f.crop=0;f.harvests=(f.harvests??0)+1;own.store=limit((own.store??0)+.45);c.hunger=limit(c.hunger-.2);c.rethink=0;
          if(own.order?.kind==='farm')own.order=undefined;
          record({t:state.elapsed,type:'crop',id:c.id,generation:c.generation,species:c.species,other:own.id});
        }else c.rethink=0;
      }else if(c.action==='castle'){
        // 城作り：土台の石垣、白い壁、屋根を少しずつ積み上げる。
        const own=homeTown(c), k=own?.castle;
        const timber=k?nearest(k,standingTrees().filter(tr=>distance(tr,k)<CASTLE_RADIUS+.8)):undefined;
        if(!own||!k||k.progress>=1||Math.hypot(k.x-c.x,k.z-c.z)>CASTLE_RADIUS+1.3){c.rethink=0;}
        else if(timber){
          // 城を築く前に、その場所の木を切り倒す。
          c.work=(c.work??0)+dt;c.fatigue=limit(c.fatigue+dt*.007);
          if(c.work>=5){c.work=undefined;fell(timber);own.stock??={};own.stock.wood=stockOf(own,'wood')+2;}
        }else{
          const before=k.progress, due=Math.min(3,Math.floor(k.progress*3)+1);
          // 城の資材は3回に分けて払う。足りなければ、指示を取り下げる。
          if((k.paid??0)<due&&pay(own,COSTS.castle))k.paid=(k.paid??0)+1;
          if((k.paid??0)<due){own.order=undefined;c.rethink=0;}
          else{
            k.progress=Math.min(1,k.progress+dt*.0016*(.5+g.strength));c.fatigue=limit(c.fatigue+dt*.007);
            if(before<.3&&k.progress>=.3)raiseCastle(k);
            if(k.progress>=1){own.order=undefined;c.rethink=0;record({t:state.elapsed,type:'castle',id:c.id,generation:c.generation,species:c.species,other:own.id});}
          }
        }
      }else if(c.action==='fish'){
        // 釣り：水辺で道具を使って魚をとる。とれた魚は自分で食べ、残りは集落の蓄えになる。
        const own=homeTown(c);
        c.roasting=(c.roasting??14)-dt;
        if(c.roasting<=0){
          c.roasting=undefined;c.rethink=0;
          // 近くの水の中に本物の魚がいれば釣り上げる。とった魚は集落へ持ち帰り、火で焼いて食べる。
          const catchable=state.creatures.filter(p=>waterOnly(p.genes)&&p.health>0&&distance(p,c)<5.5);
          const fish=nearest(c,catchable);
          if(fish&&state.creatures.filter(p=>p.species===fish.species).length>2&&rng()<.7){
            fish.health=0;
            record({t:state.elapsed,type:'death',id:fish.id,generation:fish.generation,cause:'predation',species:fish.species});
            if(own){c.meat=.4;c.hunger=limit(c.hunger-.08);own.store=limit((own.store??0)+.05);}else c.hunger=limit(c.hunger-.3);
            if(!state.history.log.some(e=>e.type==='catch'&&e.species===c.species))record({t:state.elapsed,type:'catch',id:c.id,generation:c.generation,species:c.species,other:fish.species});
          }else{
            // 水辺の魚の群れから釣り上げる。群れが少なければ、小さな貝や小魚で少しだけ。
            const school=nearest(c,(state.fish??[]).filter(f=>f.amount>=.25&&distance(f,c)<6.5));
            if(school&&rng()<.75){
              school.amount-=.25;
              // 釣った魚の一部は集落の蓄えに、残りは持ち帰って焼く。
              if(own){c.meat=.35;c.hunger=limit(c.hunger-.06);own.store=limit((own.store??0)+.05);}else c.hunger=limit(c.hunger-.25);
              if(!state.history.log.some(e=>e.type==='catch'&&e.species===c.species))record({t:state.elapsed,type:'catch',id:c.id,generation:c.generation,species:c.species});
            }else{
              c.hunger=limit(c.hunger-.05);
              if(own)own.store=limit((own.store??0)+.02);
            }
          }
        }
      }else if(c.action==='fence'){
        const own=homeTown(c);
        if(own&&(own.fence??0)<1&&!own.fencePaid&&!pay(own,COSTS.fence)){own.order=undefined;c.rethink=0;}
        else if(own&&(own.fence??0)<1){
          own.fencePaid=true;
          own.fence=Math.min(1,(own.fence??0)+dt*.0026*(.5+g.strength));c.fatigue=limit(c.fatigue+dt*.006);
          if(own.fence>=1){own.order=undefined;c.rethink=0;record({t:state.elapsed,type:'fenced',id:own.id,generation:c.generation,species:c.species});}
        }else c.rethink=0;
      }else if(c.action==='build'){
        const site=state.nests.find(n=>n.vacantAt===undefined&&n.species===c.species&&(n.level??1)<2&&distance(n,c)<1.6&&roomForHouse(n));
        // 整地（段階13）：家を建てる場所の木を先に切り倒す。切った木は資材になる。
        const stump=site?nearest(site,standingTrees().filter(tr=>distance(tr,site)<CLEAR_RADIUS)):undefined;
        const own=site?homeTown(c):undefined;
        if(site&&stump){
          c.work=(c.work??0)+dt;c.fatigue=limit(c.fatigue+dt*.007);
          if(c.work>=5){c.work=undefined;fell(stump);if(own){own.stock??={};own.stock.wood=stockOf(own,'wood')+2;}}
        }else if(site&&site.paid!==2&&!pay(own,COSTS.house)){c.rethink=0;}
        else if(site){
          site.paid=2;
          site.progress=(site.progress??0)+dt*.007*(.5+g.intelligence);c.fatigue=limit(c.fatigue+dt*.006);
          if(site.progress>=1){
            site.level=2;site.progress=0;site.strength=1;
            const sp=speciesOf(c);
            record({t:state.elapsed,type:'dwelling',id:site.id,generation:c.generation,species:c.species});
            // 同じ種族の住居が近くに3軒以上集まり、まだ集落がなければ集落が生まれる。
            const homes=state.nests.filter(n=>n.species===c.species&&(n.level??1)>=2&&distance(n,site)<TOWN_RADIUS);
            // 新しい集落は、ほかの集落から十分に離れた場所にだけ生まれる（近すぎると境で争いになるため）。
            if(sp&&homes.length>=3&&!towns.some(t=>t.abandoned===undefined&&distance(t,site)<TOWN_GAP)&&towns.filter(t=>t.abandoned===undefined).length<MAX_SETTLEMENTS){
              const x=homes.reduce((s,n)=>s+n.x,0)/homes.length, z=homes.reduce((s,n)=>s+n.z,0)/homes.length;
              const town:Settlement={id:towns.reduce((m,t)=>Math.max(m,t.id+1),0),species:c.species,x,z,founded:state.elapsed};
              towns.push(town);foundCulture(town);
              record({t:state.elapsed,type:'settlement',id:town.id,generation:c.generation,species:c.species});
              while(towns.length>MAX_SETTLEMENTS*2){const old=towns.findIndex(t=>t.abandoned!==undefined);if(old<0)break;towns.splice(old,1);}
            }
          }
        }else c.rethink=0;
      }else if(c.action==='sow'){
        if(state.food.length<MAX_PLANTS&&land.walkable(c.x,c.z)&&state.food.every(f=>Math.hypot(f.x-c.x,f.z-c.z)>.8)){
          state.food.push({x:c.x,z:c.z,amount:.12,age:0,bare:0});
        }
        c.rethink=0;
      }else if(c.action==='hunt'&&!peer&&!human){
        const egg=state.eggs!.find(e=>distance(e,c)<1.4&&e.species!==c.species);
        if(egg){state.eggs=state.eggs!.filter(e=>e!==egg);c.hunger=limit(c.hunger-.3);}
        c.rethink=0;
      }else if(c.action==='play'){
        c.stress=limit(c.stress-dt*.22);c.loneliness=limit(c.loneliness-dt*.25);
        if(peer)touchBond(c,peer.id,{affinity:dt*.04,trust:dt*.02},state.elapsed);
      }else if(c.action==='court'&&peer&&compatible(c,peer)&&c.cooldown<=0){
        birth(c,peer,born);
      }
      // 子育て：親のそばにいる幼い子は、親から食べ物を分けてもらえる（親は少し空腹になる）。
      if(!adult){
        const keeper=state.creatures.find(p=>c.parents.includes(p.id)&&p.health>0&&distance(p,c)<2&&p.hunger<.65&&!canProvision(p.genes));
        if(keeper&&c.hunger>.2){c.hunger=limit(c.hunger-dt*.02);keeper.hunger=limit(keeper.hunger+dt*.008);}
      }
      // 道具の発見：腕があり知能の高い成体が、まれに道具の使い方を見つける。種族全体に伝わる。
      const kind=speciesOf(c);
      if(kind&&kind.tools===undefined&&adult&&g.arms&&g.intelligence>.55&&canUse(g,'tools')&&rng()<dt*.0012*(g.intelligence-.5)*2){
        kind.tools=state.elapsed;
        record({t:state.elapsed,type:'tools',id:c.id,generation:c.generation,species:c.species});
      }
      // 武器の発見（段階10）：道具を使う種族の賢い成体が、立っている木と岩のそばで、木と石を組み合わせた武器を作る。
      if(kind&&kind.tools!==undefined&&kind.weapons===undefined&&adult&&g.arms&&g.intelligence>.65&&canUse(g,'weapons')&&rng()<dt*.002&&
        standingTrees().some(t=>distance(t,c)<3)&&land.features.some(f=>f.type==='rock'&&distance(f,c)<3)){
        kind.weapons=state.elapsed;
        record({t:state.elapsed,type:'weapons',id:c.id,generation:c.generation,species:c.species});
      }
      // 住居や洞穴で眠ると、寒さや暑さの負担が軽くなる。
      const cave=inCave(c)?state.caves!.find(v=>distance(v,c)<1.2):undefined;
      if(cave)cave.strength=1;
      const sheltered=Boolean(cave)||c.action==='sleep'&&state.nests.some(n=>(n.level??1)>=2&&n.species===c.species&&distance(n,c)<1.8);
      // 体調の回復と衰え。飢え・渇き・気候の負担・老化が重なると体力が尽きる。
      let drain=0;
      if(c.hunger>.9)drain+=(c.hunger-.9)*.24;
      if(c.thirst>.9)drain+=(c.thirst-.9)*.24;
      drain+=strain*.009*(sheltered?.3:1)+(c.sick??0)*.008;
      if(elder)drain+=.03*(c.age/life-ELDER)/(1-ELDER);
      const recover=c.hunger<.7&&c.thirst<.7?.006:0;
      c.health=limit(c.health+dt*(recover-drain));
      if(c.health<=0||c.age>life*1.3){
        c.health=0;
        const cause=c.age>=life?'age':(c.sick??0)>.5?'disease':c.hunger>.9?'hunger':c.thirst>.9?'thirst':strain>.3?'climate':state.disaster&&nature.inDisaster(c)?'disaster':'age';
        record({t:state.elapsed,type:'death',id:c.id,generation:c.generation,cause});
      }
    }
    // 家系の記録（Phase 5）：新しく現れた個体を記録し、大人になる・年老いるといった節目を残す。
    {
      const book=state.lineage??={};
      for(const c of [...state.creatures,...born]){
        const rec=book[c.id]??addRecord(book,{id:c.id,species:c.species,parents:[...c.parents],generation:c.generation,born:state.elapsed-c.age/aging},
          c.parents.length?'born':state.elapsed>5?'arrived':'born',state.elapsed);
        if(rec.species!==c.species)rec.species=c.species;
        if(c.parents.length&&isAdult(c)&&!rec.life.some(m=>m.kind==='grown'))moment(book,c.id,{t:state.elapsed,kind:'grown'});
        if(c.age>lifeOf(c.genes)*ELDER&&!rec.life.some(m=>m.kind==='elder'))moment(book,c.id,{t:state.elapsed,kind:'elder'});
      }
      if(Math.floor(state.elapsed/60)!==Math.floor((state.elapsed-dt)/60))prune(book,state.creatures.map(c=>c.id),(state.favorites??[]).map(f=>f.id));
    }
    const deceased=state.creatures.filter(c=>c.health<=0);
    const dead=deceased.length;
    // 亡きがら（Phase 6）：その場に残り、分解されて土に還る。食べられた場合は小さく残る。
    for(const c of deceased){
      const eaten=state.history.log.some(e=>e.type==='death'&&e.id===c.id&&e.cause==='predation');
      if(!waterOnly(c.genes)&&land.height(c.x,c.z)>-.1)(state.carcasses??=[]).push({x:c.x,z:c.z,amount:bodySize(c.genes)*(eaten?.2:.6),t:state.elapsed,species:c.species});
    }
    if((state.carcasses?.length??0)>40)state.carcasses=state.carcasses!.slice(-40);
    if(dead)for(const c of state.creatures){
      if(c.health<=0||(archetype(c.genes.form)?.primate??0)<3||c.action==='hunt')continue;
      if(deceased.some(p=>distance(c,p)<7&&(c.parents.includes(p.id)||p.parents.includes(c.id)||
        p.species===c.species&&c.genes.social>.7)))c.gesture={kind:'grief',until:state.elapsed+7};
    }
    if(dead||born.length){
      state.history.deaths+=dead;
      state.creatures=state.creatures.filter(c=>c.health>0).concat(born);
      if(!state.creatures.length&&living)record({t:state.elapsed,type:'extinct',id:-1,generation:state.history.generation});
      // 種族ごとの個体数を数え、最大数の更新と絶滅を記録する。
      const counts=new Map<number,number>();
      for(const c of state.creatures)counts.set(c.species,(counts.get(c.species)??0)+1);
      // 卵が残っている種族は、まだ絶滅していない。
      for(const e of state.eggs!)if(!counts.has(e.species))counts.set(e.species,0);
      for(const sp of state.species){
        if(sp.extinct!==undefined)continue;
        const n=counts.get(sp.id)??0;
        sp.peak=Math.max(sp.peak,n);
        if(n===0&&!state.eggs!.some(e=>e.species===sp.id)){sp.extinct=state.elapsed;rememberSpecies(archive,sp);record({t:state.elapsed,type:'speciesExtinct',id:-1,generation:state.history.generation,species:sp.id});}
      }
    }
  }
  /**
   * マスターモード（P13-03）：島の成体を外へ移す。開拓時は同種の小群、通常の交換では縁の1体を送る。
   * お気に入り・子・集落の住人・追尾の対象（avoid）は送り出さない。送り出した個体の情報を返す。
   */
  function emigrate(avoid?:number,accept?:(genes:Genome,x:number,z:number)=>boolean,exploring=false){
    const kept=new Set((state.favorites??[]).map(f=>f.id));
    const eligible=state.creatures.filter(c=>!kept.has(c.id)&&c.id!==avoid&&isAdult(c)&&c.home===undefined&&c.pen===undefined&&!c.hidden&&
      (exploring||Math.hypot(c.x,c.z)>land.edgeAt(Math.atan2(c.z,c.x))-6)&&(!accept||accept(c.genes,c.x,c.z)));
    if(!eligible.length)return [];
    let group:Creature[];
    if(exploring){
      const bySpecies=new Map<number,Creature[]>();
      for(const c of eligible){
        const members=bySpecies.get(c.species)??[];
        members.push(c);bySpecies.set(c.species,members);
      }
      group=[...bySpecies.values()].filter(g=>g.length>=2&&g[0].genes.diet!=='meat')
        .sort((a,b)=>b.length-a.length)[0]?.slice(0,3)??[];
    }else group=[eligible[Math.floor(rng()*eligible.length)]];
    for(const c of group)state.creatures.splice(state.creatures.indexOf(c),1);
    return group.map(c=>({genes:{...c.genes},species:c.species,x:c.x,z:c.z}));
  }
  /**
   * マスターモード（P13-03）：島の外の個体群から1体を島の縁へ迎え入れる。島にいない種族なら島の種族の一覧に加える。
   */
  function admit(genes:Genome,species:{id:number;name:string;born:number;ancestor:number|null},near:Point):number|undefined{
    const radius=bodyRadius(genes), water=waterOnly(genes);
    const fits=(x:number,z:number)=>water?land.swimmable(x,z):land.walkable(x,z,radius);
    let spot:Point|undefined;
    const angle=Math.atan2(near.z,near.x);
    for(let i=0;i<40&&!spot;i++){const a=angle+(rng()-.5)*.6, r=land.edgeAt(a)-1-rng()*5, x=Math.cos(a)*r, z=Math.sin(a)*r;if(fits(x,z))spot={x,z};}
    if(!spot)return undefined;
    if(!state.species.some(sp=>sp.id===species.id&&sp.extinct===undefined)){
      const old=state.species.find(sp=>sp.id===species.id);
      if(old)old.extinct=undefined;
      else addSpecies({id:species.id,key:speciesKey(genes),name:species.name,born:species.born,ancestor:species.ancestor,peak:1,arrived:state.elapsed},genes);
    }
    const id=state.nextId++;
    state.creatures.push({...spot,id,genes:{...genes},hunger:.4,thirst:.3,fatigue:.3,age:lifeOf(genes)*.3,health:1,stress:0,alert:0,loneliness:0,
      temperature:settings.temperature,fertility:0,action:'explore',angle:angle+Math.PI,moving:false,memory:{},nocturnal:rng()<.2,target:place(),rethink:0,
      generation:state.history.generation,parents:[],offspring:0,cooldown:20,species:species.id});
    return id;
  }
  /** マスターモード（P13-03）：島の外で生まれた種族の番号を、島の種族と重ならないよう記録する。 */
  function registerSpecies(sp:{id:number;name:string;born:number;ancestor:number|null},genes:Genome){
    rememberSpecies(archive,{...sp,key:speciesKey(genes),peak:1},genes);
  }
  return {state,step,breedingFailures,emigrate,admit,registerSpecies,nextSpeciesId:()=>nextSpeciesId(archive),edgeAt:(a:number)=>land.edgeAt(a)};
}

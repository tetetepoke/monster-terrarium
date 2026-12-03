// 生命の脳（PROJECT LIVING WORLD Phase 2）：欲求・性格・行動の継続と、行動の理由。
// 判断の土台は ecosystem.ts の Utility AI（行動の候補に点数をつけ、いちばん高いものを選ぶ）。
// ここでは、欲求どうしの競合（怖いときは食べない、子が危ないときは疲れていても守る）と、
// 性格・行動の継続時間（ヒステリシス）を点数に反映し、選んだ理由を言葉にする。

import type { Action, Creature, Genome } from './ecosystem';

/** 性格（0〜1の連続値）。生まれつきの遺伝子に、経験で少しずつ変わる分を足す。 */
export type Temperament = { boldness: number; caution: number; curiosity: number; aggression: number; sociability: number; playfulness: number };
/** 経験で変わった性格の分（保存される、各 -0.3〜0.3）。 */
export type TemperShift = { bold?: number; social?: number; curious?: number };

const clamp = (v: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

export function temperament(g: Genome, shift: TemperShift | undefined): Temperament {
  const bold = clamp(.25 + g.aggression * .35 + g.curiosity * .3 + g.strength * .15 + (shift?.bold ?? 0));
  return {
    boldness: bold,
    caution: clamp(1 - bold * .8 + g.intelligence * .2 - .1),
    curiosity: clamp(g.curiosity + (shift?.curious ?? 0)),
    aggression: clamp(g.aggression),
    sociability: clamp(g.social + (shift?.social ?? 0)),
    playfulness: clamp(.3 + g.curiosity * .35 + g.social * .25 - g.aggression * .2),
  };
}

/** 経験で性格が少し変わる（大きく変わりすぎないよう、上限つき）。 */
export function learnTemper(c: Pick<Creature, 'temper'>, change: TemperShift) {
  const t = c.temper ??= {};
  for (const k of Object.keys(change) as (keyof TemperShift)[]) t[k] = clamp((t[k] ?? 0) + (change[k] ?? 0), -.3, .3);
}

/** 欲求（0〜1）。いくつかは既存の状態（空腹・渇き・疲労・ストレス）そのもの。 */
export type Drives = {
  hunger: number; thirst: number; fatigue: number; cold: number; heat: number; health: number;
  fear: number; safety: number; curiosity: number; social: number; mating: number; parenting: number;
  territory: number; stress: number; play: number;
};

export function drives(c: Creature, t: Temperament, ctx: { threat: number; kinNear: number; homeNear: boolean; childrenNear: number; childInDanger: boolean; young: number; cold: number; heat: number; ownsNest: boolean }): Drives {
  const fear = clamp(ctx.threat * (.55 + t.caution * .6) + c.stress * .35);
  const safety = clamp(.55 + (ctx.homeNear ? .2 : 0) + Math.min(.25, ctx.kinNear * .07) - fear * .8 - c.stress * .3 - (c.sick ?? 0) * .3);
  return {
    hunger: c.hunger, thirst: c.thirst, fatigue: c.fatigue, cold: ctx.cold, heat: ctx.heat, health: c.health,
    fear, safety,
    curiosity: clamp(t.curiosity * safety),
    social: clamp(c.loneliness * .6 + t.sociability * .3),
    mating: c.fertility,
    parenting: clamp(ctx.childrenNear * .35 + (ctx.childInDanger ? .7 : 0)),
    territory: ctx.ownsNest ? clamp(t.aggression * .7 + .1) : 0,
    stress: c.stress,
    play: clamp((1 - ctx.young) < .5 ? t.playfulness * safety * (1 - c.hunger) * (1 - c.fatigue) : t.playfulness * safety * .25),
  };
}

/** 行動を最低これだけは続ける（秒）。逃げる・隠れるは短く、ほかの行動へ割り込める。 */
export const MIN_DURATION: Partial<Record<Action, number>> = {
  eat: 4, drink: 3, sleep: 12, explore: 5, play: 5, court: 4, follow: 3, rest: 10, build: 6, farm: 5, collect: 5,
  castle: 6, fence: 6, cook: 5, dig: 6, fish: 8, visit: 8, celebrate: 6, hunt: 3, flee: 1.5, hide: 3, guard: 3, watch: 1.5, patrol: 6, scavenge: 4,
};
/** すぐに割り込める緊急の行動。 */
export const URGENT: ReadonlySet<Action> = new Set<Action>(['flee', 'hide', 'contest', 'hunt', 'guard']);

/**
 * 点数を欲求の競合で調整する：
 * - 怖いときは、食べる・飲む・眠る・遊ぶ・探検・求愛・休むの点数が下がり、逃げる・隠れるが上がる（臆病なほど強く）。
 * - 好奇心は安心しているときの探検を、遊び心は安心している若い個体の遊びを後押しする。
 * - 行動を始めてすぐは、その行動を続ける点数が上がる（ヒステリシス）。緊急の行動はいつでも割り込める。
 */
export function weigh(options: { action: Action; score: number }[], d: Drives, t: Temperament, current: Action, since: number) {
  const calm: ReadonlySet<Action> = new Set<Action>(['eat', 'drink', 'sleep', 'play', 'explore', 'court', 'rest', 'celebrate', 'gather']);
  for (const o of options) {
    if (calm.has(o.action)) o.score -= d.fear * (.55 + t.caution * .5);
    if (o.action === 'flee' || o.action === 'hide') o.score += d.fear * t.caution * .35;
    if (o.action === 'explore') o.score += d.curiosity * .12 * (1 - d.parenting);
    if (o.action === 'play') o.score += d.play * .3;
    // 散歩や回り道はいつでもやめられる（目的のある行動を妨げないように）。
    if (o.action === current && !URGENT.has(o.action) && o.action !== 'explore' && o.action !== 'walk') {
      const hold = MIN_DURATION[o.action] ?? 3;
      if (since < hold) o.score += .1 + .2 * (1 - since / hold);
    }
  }
}

/** 何もしない時間の過ごし方。 */
export type Leisure = 'bask' | 'shade' | 'company' | 'idle';

/** 何もしない時間の点数：お腹も喉も満ち、安心しているとき。疲れが中くらいのとき、昼下がりや夕方に起きやすい。 */
export function leisureScore(d: Drives, daylight: number) {
  const content = (1 - d.hunger) * (1 - d.thirst);
  const tired = d.fatigue > .25 && d.fatigue < .7 ? .12 : 0;
  const hour = daylight > .35 && daylight < .8 ? .06 : 0;
  // 子を育てているあいだは、休むより子の世話を優先する。
  return .07 + d.safety * .28 * content + tired + hour - d.fear * .6 - d.parenting * .25;
}

/** 休み方：寒い昼は日なた、暑い昼は木陰、人恋しいときは仲間のそば、それ以外はその場でぼんやり。 */
export function leisureKind(d: Drives, daylight: number): Leisure {
  if (daylight > .45 && d.cold > .08) return 'bask';
  if (daylight > .45 && d.heat > .05) return 'shade';
  if (d.social > .45) return 'company';
  return 'idle';
}

/** 行動の理由（実際の判断に使った欲求から作る。存在しない理由は書かない）。 */
export function reasonFor(action: Action, d: Drives, extra: { leisure?: Leisure; threatName?: string; order?: string } = {}): string {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  switch (action) {
    case 'eat': return `お腹が空いた（空腹 ${pct(d.hunger)}）`;
    case 'drink': return `喉が渇いた（渇き ${pct(d.thirst)}）`;
    case 'sleep': return d.fatigue > .5 ? `疲れた（疲労 ${pct(d.fatigue)}）` : '眠る時間';
    case 'flee': return extra.threatName ? `${extra.threatName}が怖い（恐怖 ${pct(d.fear)}）` : `危険を感じた（恐怖 ${pct(d.fear)}）`;
    case 'hide': return `身を隠す（恐怖 ${pct(d.fear)}）`;
    case 'hunt': return `獲物を狙う（空腹 ${pct(d.hunger)}）`;
    case 'court': return `相手を探す（繁殖欲求 ${pct(d.mating)}）`;
    case 'follow': return '親についていく';
    case 'guard': return `子を守る（子育て ${pct(d.parenting)}）`;
    case 'play': return `遊びたい（安心 ${pct(d.safety)}）`;
    case 'explore': return d.curiosity > .4 ? `まわりが気になる（好奇心 ${pct(d.curiosity)}）` : 'あたりを歩く';
    case 'contest': return d.territory > .3 ? '縄張りを守る' : '取り合い';
    case 'rest': return extra.leisure === 'bask' ? '日なたで体を温める' : extra.leisure === 'shade' ? '木陰で涼む' : extra.leisure === 'company' ? '仲間のそばで過ごす' : `ひと休み（安心 ${pct(d.safety)}）`;
    case 'visit': return 'ほかの集落へ出かける';
    case 'walk': return '行き止まりを避けて回り道、または苦手な相手から離れる';
    case 'scavenge': return `亡きがらを食べる（空腹 ${pct(d.hunger)}）`;
    case 'watch': return `遠くの捕食者の様子をうかがう（恐怖 ${pct(d.fear)}）`;
    case 'patrol': return `縄張りを見回る（縄張り意識 ${pct(d.territory)}）`;
    case 'relocate': return '食べ物の多い場所へ巣を移す';
    case 'climb': return '木に登る';
    case 'dig': return '巣穴を掘る';
    case 'cook': return '獲物を火で焼く';
    case 'celebrate': return '祭りに加わる';
    case 'gather': case 'provision': case 'pantry': return '家族の食べ物を運ぶ';
    case 'sow': return '種をまく';
    case 'herd': case 'pen': return '家畜の世話';
    case 'rally': return '狩りの仲間と集まる';
    case 'build': case 'fence': case 'farm': case 'castle': case 'collect': case 'fish':
      return extra.order ? `リーダーの「${extra.order}」の指示` : ({ build: '家を建てる', fence: '柵を作る', farm: '畑仕事', castle: '城を築く', collect: '資材を集める', fish: '魚を釣る' } as Record<string, string>)[action];
    default: return '';
  }
}

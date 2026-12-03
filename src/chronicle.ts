// 世界の歴史（PROJECT LIVING WORLD Phase 9）：実際に起きた重要な出来事だけを年表に残す。
// 出来事の記録（history.log）は新しいものから上限で消えていくため、重要なものを別に残す（最大 MAX_ENTRIES 件）。
// 文章は表示のときに、そのときの名前（種族名・集落名）で作る。

import type { LifeEvent, State } from './ecosystem';

export const MAX_ENTRIES = 300;
/** 年表に残す出来事の種類。 */
const IMPORTANT = new Set<LifeEvent['type']>(['species', 'speciesExtinct', 'extinct', 'arrival', 'tools', 'weapons', 'cooking', 'settlement', 'abandoned',
  'disaster', 'epidemic', 'frontier', 'fenced', 'field', 'castle', 'clash', 'livestock', 'friendship', 'raid', 'trade', 'cave', 'catch', 'crop', 'leader']);
/** 種類ごとに、最初の1回だけ残すもの（何度も起きるため）。 */
const FIRST_ONLY = new Set<LifeEvent['type']>(['trade', 'friendship', 'cave', 'catch', 'crop', 'leader', 'raid']);

export function chronicle(state: State, event: LifeEvent) {
  if (!IMPORTANT.has(event.type)) return;
  const list = state.chronicle ??= [];
  if (FIRST_ONLY.has(event.type) && list.some(e => e.type === event.type && e.species === event.species && e.other === event.other)) return;
  list.push({ ...event });
  if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
}

/** 年表の1行の文章。 */
export function describeEvent(e: LifeEvent, names: { species: (id?: number) => string; town: (id?: number) => string }) {
  const sp = names.species(e.species), town = names.town;
  switch (e.type) {
    case 'species': return `新しい種族「${sp}」が生まれた`;
    case 'speciesExtinct': return `種族「${sp}」が絶滅した`;
    case 'extinct': return 'すべての生命が絶えた';
    case 'arrival': return `「${sp}」がこの島にやってきた`;
    case 'tools': return `「${sp}」が道具を使い始めた`;
    case 'weapons': return `「${sp}」が武器を作った`;
    case 'cooking': return `「${sp}」が火で焼いて食べるようになった`;
    case 'settlement': return `「${sp}」の集落が生まれた`;
    case 'abandoned': return `「${sp}」の集落が無人になった`;
    case 'disaster': return { flood: '洪水が起きた', eruption: '火山が噴火した', wildfire: '山火事が起きた' }[e.disaster ?? 'flood'] ?? '災害が起きた';
    case 'epidemic': return '病気が広がった';
    case 'frontier': return '島の土地が広がった';
    case 'fenced': return `「${town(e.id)}」のまわりに柵ができた`;
    case 'field': return `「${town(e.other)}」に畑ができた`;
    case 'crop': return `「${town(e.other)}」で初めて野菜が実った`;
    case 'castle': return `「${town(e.other)}」に城が完成した`;
    case 'clash': return `「${town(e.id)}」と「${town(e.other)}」の境で争いが始まった`;
    case 'livestock': return `「${town(e.id)}」で家畜を飼い始めた`;
    case 'friendship': return `「${town(e.id)}」と「${town(e.other)}」が友好を結んだ`;
    case 'raid': return `「${town(e.id)}」が「${town(e.other)}」を襲った`;
    case 'trade': return `「${town(e.id)}」と「${town(e.other)}」が初めて交易した`;
    case 'cave': return `「${sp}」が洞穴を掘った`;
    case 'catch': return `「${sp}」が初めて魚を釣った`;
    case 'leader': return `「${town(e.other)}」に初めてのリーダーが現れた`;
    default: return '';
  }
}

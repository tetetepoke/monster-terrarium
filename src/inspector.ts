// 個体観察画面（PROJECT LIVING WORLD Phase 9）：追尾中の生き物の基本情報・状態・記憶・関係・人生・家系図・遺伝。
// 表示するのはシミュレーションに実際にある値だけ（行動の理由は判断のときに作られた言葉 `Creature.why`）。
// 亡くなった個体も、家系の記録から人生と家系図を見られる。お気に入りと呼び名は観察のための印で、生き物には影響しない。

import { archetype, stageNames } from './bestiary';
import { isAdult, lifeOf, type Creature, type State } from './ecosystem';
import { ancestors, childrenOf, descendants, type LifeKind, type Record as LifeRecord } from './lineage';
import { temperament } from './mind';
import { personName } from './species';

const actionNames: { [k: string]: string } = {
  walk: '歩く', eat: '食べる', sleep: '眠る', drink: '水を飲む', explore: 'あたりを歩く', hunt: '狩り', play: '遊ぶ', flee: '逃げる',
  court: '求愛', follow: '親についていく', build: '家を建てる', sow: '種まき', climb: '木登り', visit: '訪問', celebrate: '祭り', dig: '穴掘り',
  cook: '料理', relocate: '巣の引っ越し', contest: '争い', fish: '釣り', fence: '柵作り', gather: '食べ物集め', provision: '食べ物運び',
  pantry: '蓄えを食べる', hide: '隠れる', rally: '狩りの集合', herd: '家畜の世話', pen: '囲いの中', farm: '畑仕事', castle: '城作り',
  collect: '資材集め', rest: '休む', guard: '子を守る', watch: '見張る', patrol: '見回り', scavenge: '死肉を食べる',
};
const lifeNames: { [k in LifeKind]: string } = {
  born: '誕生', hatched: '卵からかえる', arrived: 'この島へやってくる', grown: '大人になる', independent: '独り立ち', firstHunt: '初めての狩り',
  nest: '巣をかまえる', mate: 'つがいになる', child: '子が生まれる', leader: 'リーダーになる', elder: '年老いる', died: '亡くなる',
};
const causeNames: { [k: string]: string } = { age: '寿命', hunger: '飢え', thirst: '渇き', predation: '捕食', climate: '寒さ・暑さ', disaster: '災害', disease: '病気', territory: '争い' };

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const gauge = (label: string, v: number, note = '') =>
  `<div class="ins-gauge"><span>${label}</span><i style="--v:${Math.round(Math.max(0, Math.min(1, v)) * 100)}%"></i><b>${Math.round(v * 100)}%</b>${note ? `<small>${note}</small>` : ''}</div>`;
const minutes = (sec: number) => sec < 60 ? `${Math.round(sec)}秒` : sec < 3600 ? `${Math.round(sec / 60)}分` : `${(sec / 3600).toFixed(1)}時間`;
const TABS = ['基本', '状態', '記憶', '関係', '人生', '家系図', '遺伝'] as const;
type Tab = typeof TABS[number];

export function inspector(dialog: HTMLDialogElement, getState: () => { state: State; seed: number } | undefined, onFollow: (id: number) => void) {
  let current: number | undefined, tab: Tab = '基本';
  const body = dialog.querySelector<HTMLElement>('.ins-body')!;
  const title = dialog.querySelector<HTMLElement>('.ins-title')!;
  const tabs = dialog.querySelector<HTMLElement>('.ins-tabs')!;
  const star = dialog.querySelector<HTMLButtonElement>('.ins-star')!;
  const rename = dialog.querySelector<HTMLButtonElement>('.ins-rename')!;
  tabs.innerHTML = TABS.map(t => `<button type="button" data-tab="${t}">${t}</button>`).join('');
  tabs.addEventListener('click', e => { const t = (e.target as HTMLElement).dataset.tab as Tab | undefined; if (t) { tab = t; render(); } });
  body.addEventListener('click', e => {
    const id = Number((e.target as HTMLElement).dataset.id);
    if (Number.isFinite(id) && (e.target as HTMLElement).dataset.id) { current = id; render(); }
    const follow = Number((e.target as HTMLElement).dataset.follow);
    if (Number.isFinite(follow) && (e.target as HTMLElement).dataset.follow) { onFollow(follow); dialog.close(); }
  });
  star.addEventListener('click', () => {
    const w = getState(); if (!w || current === undefined) return;
    const list = w.state.favorites ??= [];
    const i = list.findIndex(f => f.id === current);
    if (i >= 0) list.splice(i, 1); else list.push({ id: current });
    render();
  });
  rename.addEventListener('click', () => {
    const w = getState(); if (!w || current === undefined) return;
    const list = w.state.favorites ??= [];
    let fav = list.find(f => f.id === current);
    const name = prompt('この個体の呼び名（空欄で元の名前に戻す）', fav?.name ?? '');
    if (name === null) return;
    if (!fav) { fav = { id: current }; list.push(fav); }
    fav.name = name.trim().slice(0, 16) || undefined;
    render();
  });

  function nameOf(state: State, seed: number, id: number) {
    return state.favorites?.find(f => f.id === id)?.name ?? personName(id, seed);
  }
  function link(state: State, seed: number, id: number) {
    const rec = state.lineage?.[id], alive = state.creatures.some(c => c.id === id);
    const sp = state.species.find(s => s.id === rec?.species)?.name ?? state.speciesArchive?.find(s => s.id === rec?.species)?.name ?? '';
    return `<button type="button" class="ins-link${alive ? '' : ' ins-dead'}" data-id="${id}">${esc(nameOf(state, seed, id))}${sp ? `<small>${esc(sp)}</small>` : ''}${alive ? '' : '<small>†</small>'}</button>`;
  }

  function render() {
    const w = getState();
    if (!w || current === undefined) return;
    const { state, seed } = w;
    const c = state.creatures.find(x => x.id === current);
    const rec: LifeRecord | undefined = state.lineage?.[current];
    const fav = state.favorites?.find(f => f.id === current);
    title.textContent = nameOf(state, seed, current);
    star.textContent = fav ? '★ お気に入り' : '☆ お気に入り';
    star.setAttribute('aria-pressed', String(!!fav));
    for (const b of tabs.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.tab === tab));
    body.innerHTML = section(state, seed, c, rec);
  }

  function section(state: State, seed: number, c: Creature | undefined, rec: LifeRecord | undefined): string {
    const id = current!;
    const spId = c?.species ?? rec?.species;
    const sp = state.species.find(s => s.id === spId) ?? state.speciesArchive?.find(s => s.id === spId);
    const form = c ? archetype(c.genes.form) : undefined;
    if (tab === '基本') {
      const rows: [string, string][] = [['ID', `#${id}`], ['種族', `${sp?.name ?? '不明'}${form ? `（${form.emoji} ${form.name}のなかま）` : ''}`]];
      if (c) {
        const life = lifeOf(c.genes), t = temperament(c.genes, c.temper);
        const stage = form?.primate ? stageNames[form.primate] : '';
        rows.push(['年齢', `${minutes(c.age)}（${isAdult(c) ? c.age > life * .8 ? '老年' : '成熟' : '幼少'}${stage ? '・' + stage : ''}）`]);
        rows.push(['世代', `第${c.generation}世代`]);
        const traits = [t.boldness > .6 ? '大胆' : t.boldness < .4 ? '臆病' : '', t.caution > .6 ? '慎重' : '', t.curiosity > .6 ? '好奇心旺盛' : '',
          t.aggression > .6 ? '攻撃的' : t.aggression < .25 ? '温厚' : '', t.sociability > .6 ? '社交的' : t.sociability < .3 ? '単独を好む' : '', t.playfulness > .6 ? '遊び好き' : ''].filter(Boolean);
        rows.push(['性格', traits.join('・') || 'おだやか']);
        rows.push(['健康', `${Math.round(c.health * 100)}%${(c.sick ?? 0) > .2 ? '（病気）' : ''}`]);
        rows.push(['いまの行動', actionNames[c.action] ?? c.action]);
        rows.push(['行動の理由', c.why ? esc(c.why) : '（まだ判断していない）']);
      } else rows.push(['状態', rec?.died !== undefined ? `亡くなった（${causeNames[rec.cause ?? ''] ?? rec.cause}）` : '記録のみ']);
      return `<dl class="ins-rows">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>` +
        (c ? `<button type="button" class="ins-follow" data-follow="${id}">この個体を追う</button>` : '');
    }
    if (!c && ['状態', '記憶', '遺伝'].includes(tab)) return '<p class="ins-note">亡くなった個体のため、この記録は残っていません。人生と家系図は見られます。</p>';
    if (tab === '状態' && c) {
      const t = temperament(c.genes, c.temper);
      return gauge('空腹', c.hunger) + gauge('喉の渇き', c.thirst) + gauge('疲労', c.fatigue) + gauge('健康', c.health) +
        gauge('ストレス・恐怖', c.stress) + gauge('安心', Math.max(0, 1 - c.stress * .8 - (c.sick ?? 0) * .3)) + gauge('寂しさ', c.loneliness) +
        gauge('好奇心', t.curiosity) + gauge('繁殖欲求', c.fertility) + `<p class="ins-note">体温のめやす ${Math.round(c.temperature)}℃</p>`;
    }
    if (tab === '記憶' && c) {
      const m = c.memory, now = state.elapsed;
      const sites = (list: { x: number; z: number; time: number; value: number }[] | undefined, label: string) =>
        (list ?? []).map(s => `<li>${label}（${Math.round(Math.hypot(s.x - c.x, s.z - c.z))}m先・${minutes(now - s.time)}前・確かさ ${Math.round(Math.abs(s.value) * 100)}%）</li>`).join('');
      const items = [
        sites(m.foodSites?.filter(s => s.value > 0), '食べ物のある場所'), sites(m.foodSites?.filter(s => s.value < 0), '食べ物がなかった場所'),
        sites(m.riskSites, '危ない場所'),
        m.water ? `<li>水場（${Math.round(Math.hypot(m.water.x - c.x, m.water.z - c.z))}m先）</li>` : '',
        m.bed ? `<li>寝床（${Math.round(Math.hypot(m.bed.x - c.x, m.bed.z - c.z))}m先）</li>` : '',
      ].join('');
      return items ? `<ul class="ins-list">${items}</ul>` : '<p class="ins-note">まだ覚えている場所はない。</p>';
    }
    if (tab === '関係') {
      const parents = (rec?.parents ?? c?.parents ?? []).map(p => link(state, seed, p)).join('') || '（記録なし）';
      const kids = state.lineage ? childrenOf(state.lineage, id).map(r => link(state, seed, r.id)).join('') : '';
      const bonds = (c?.bonds ?? []).slice().sort((a, b) => (b.affinity + b.trust) - (a.affinity + a.trust)).map(b => {
        const words = [b.affinity > .15 ? '親しい' : '', b.trust > .15 ? '信頼' : '', b.fear > .2 ? '怖い' : '', b.hostility > .2 ? '嫌い' : ''].filter(Boolean).join('・') || 'ほのかな関係';
        return `<li>${link(state, seed, b.id)} <span>${words}</span></li>`;
      }).join('');
      return `<h4>親</h4><div class="ins-links">${parents}</div><h4>子</h4><div class="ins-links">${kids || '（まだいない）'}</div>` +
        `<h4>関わりのある個体</h4>${bonds ? `<ul class="ins-list">${bonds}</ul>` : '<p class="ins-note">まだ特別な関わりはない。</p>'}`;
    }
    if (tab === '人生') {
      const life = rec?.life ?? [];
      if (!life.length) return '<p class="ins-note">記録はまだない。</p>';
      return `<ol class="ins-life">${life.map(m => `<li><time>${minutes(m.t)}</time>${lifeNames[m.kind]}${m.kind === 'died' ? `（${causeNames[m.detail ?? ''] ?? m.detail}）` : m.kind === 'mate' || m.kind === 'child' ? `：${link(state, seed, Number(m.detail))}` : ''}</li>`).join('')}</ol>`;
    }
    if (tab === '家系図') {
      const book = state.lineage ?? {};
      const up = ancestors(book, id, 2), down = descendants(book, id, 2);
      const row = (label: string, list: LifeRecord[]) => list.length ? `<h4>${label}</h4><div class="ins-links">${list.map(r => link(state, seed, r.id)).join('')}</div>` : '';
      const grand = up.filter(r => !(book[id]?.parents ?? []).includes(r.id)), parents = up.filter(r => (book[id]?.parents ?? []).includes(r.id));
      const kids = down.filter(r => r.parents.includes(id)), grandkids = down.filter(r => !r.parents.includes(id));
      return `<div class="ins-tree">${row('祖父母', grand)}${row('親', parents)}<h4>本人</h4><div class="ins-links">${link(state, seed, id)}</div>${row('子', kids)}${row('孫', grandkids)}</div>` +
        (!up.length && !down.length ? '<p class="ins-note">家系の記録はまだない。</p>' : '');
    }
    if (tab === '遺伝' && c) {
      const g = c.genes, parents = c.parents.map(p => state.creatures.find(x => x.id === p)).filter(Boolean) as Creature[];
      const trait = (label: string, key: keyof typeof g) => {
        const v = g[key] as number, from = parents.length ? parents.reduce((s, p) => s + (p.genes[key] as number), 0) / parents.length : undefined;
        const diff = from === undefined ? '' : Math.abs(v - from) > .15 ? '（親と大きく違う：突然変異のあと）' : '（親ゆずり）';
        return gauge(label, Math.max(0, Math.min(1, v / (key === 'speed' ? 2 : key === 'lifespan' ? 260 : 1))), diff);
      };
      return trait('体の大きさ', 'size') + trait('速さ', 'speed') + trait('力', 'strength') + trait('寿命', 'lifespan') + trait('知能', 'intelligence') +
        trait('耐寒', 'cold') + trait('耐熱', 'heat') + trait('代謝', 'metabolism') + trait('繁殖力', 'fertility') + trait('免疫', 'immunity') +
        `<p class="ins-note">体の型：${form ? `${form.emoji} ${form.name}` : '昔の系統'}・食性：${g.diet === 'meat' ? '肉食' : g.diet === 'plant' ? '草食' : '雑食'}</p>`;
    }
    return '';
  }

  return {
    open(id: number) { current = id; tab = '基本'; render(); if (!dialog.open) dialog.showModal(); },
    // 基本と状態だけ1秒ごとに更新する（ほかの項目は読んでいるあいだ動かさない）。
    refresh() { if (dialog.open && (tab === '基本' || tab === '状態')) render(); },
  };
}

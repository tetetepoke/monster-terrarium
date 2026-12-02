// 種族の判定と命名。体の基本形（食性・脚の数・ヒレ）が同じ系統を一つの種族とみなす。
// Three.js・DOM・IndexedDBに依存しない純粋な関数。
import type { Genome } from './ecosystem';

export type Species = {
  id: number;
  /** 体の基本形の組み合わせ（例：plant-4-0）。 */
  key: string;
  name: string;
  /** 誕生した時刻（シミュレーション秒）。 */
  born: number;
  /** 祖先の種族ID。初期の種族は null。 */
  ancestor: number | null;
  /** 最も多かったときの個体数。 */
  peak: number;
  /** 絶滅した時刻。生きている種族は undefined。 */
  extinct?: number;
  /** 道具の使い方を見つけた時刻。まだなら undefined。 */
  tools?: number;
};

export const speciesKey = (g: Genome) => `${g.diet}-${g.legs}-${g.fins ? 1 : 0}`;

const dietNames = { plant: '草食', mixed: '雑食', meat: '肉食' } as const;
/** 種族の体の特徴を短く表す（例：2本脚・草食・ヒレ）。 */
export function describe(key: string) {
  const [diet, legs, fins] = key.split('-');
  return [`${legs}本脚`, dietNames[diet as keyof typeof dietNames] ?? diet, fins === '1' ? 'ヒレ' : ''].filter(Boolean).join('・');
}

const first = ['ル', 'モ', 'ピ', 'ナ', 'コ', 'リ', 'ス', 'テ', 'ア', 'ノ', 'ク', 'ミ', 'ハ', 'ト', 'ユ', 'ソ'];
const middle = ['ピ', 'ナ', 'ム', 'ロ', 'キ', 'ポ', 'ラ', 'メ', 'ツ', 'レ', 'ヌ', 'フ'];
const last = ['ン', 'ル', 'ナ', 'ゴ', 'ミ', 'ロ', 'ス', 'ア', 'リ', 'ト', 'ポ', 'カ'];
/** 種族IDとシードから決まる名前（同じ世界なら再読み込みしても同じ）。 */
export function speciesName(id: number, seed: number) {
  let n = (Math.imul(id + 1, 0x9e3779b1) ^ seed) >>> 0;
  const take = (list: string[]) => { const v = list[n % list.length]; n = Math.floor(n / list.length) ^ (n >>> 7); return v; };
  return take(first) + take(middle) + take(last);
}

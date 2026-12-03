// 個体間の関係（PROJECT LIVING WORLD Phase 4）：信頼・愛着・恐れ・敵意を、相手ごとに少しだけ覚える。
// 一緒に遊ぶ・そばで眠る・食べ物を分けると親しくなり、争う・追われると敵意や恐れが生まれる。
// 関係は時間とともに薄れ、強いものだけが残る（1個体あたり最大 MAX_BONDS 件、保存データを大きくしない）。
// これは動物の行動を再現するための、シミュレーション上の内部モデル。

export type Bond = { id: number; trust: number; affinity: number; fear: number; hostility: number; seen: number };
export const MAX_BONDS = 8;
const clamp = (v: number, lo = -1, hi = 1) => Math.max(lo, Math.min(hi, v));
const strength = (b: Bond) => Math.abs(b.trust) + Math.abs(b.affinity) + b.fear + b.hostility;

export function bondWith(bonds: readonly Bond[] | undefined, id: number) {
  return bonds?.find(b => b.id === id);
}

/** 関係を変える。なければ作り、件数が多すぎれば弱い関係から忘れる。 */
export function touchBond(owner: { bonds?: Bond[] }, id: number, change: Partial<Omit<Bond, 'id' | 'seen'>>, now: number) {
  const bonds = owner.bonds ??= [];
  let b = bonds.find(x => x.id === id);
  if (!b) { b = { id, trust: 0, affinity: 0, fear: 0, hostility: 0, seen: now }; bonds.push(b); }
  b.trust = clamp(b.trust + (change.trust ?? 0));
  b.affinity = clamp(b.affinity + (change.affinity ?? 0));
  b.fear = clamp(b.fear + (change.fear ?? 0), 0, 1);
  b.hostility = clamp(b.hostility + (change.hostility ?? 0), 0, 1);
  b.seen = now;
  if (bonds.length > MAX_BONDS) {
    bonds.sort((a, c) => strength(c) - strength(a));
    bonds.length = MAX_BONDS;
  }
  return b;
}

/** 関係は少しずつ薄れる（約30分で半分）。ほとんど何もない関係は忘れる。 */
export function fadeBonds(owner: { bonds?: Bond[] }, dt: number) {
  if (!owner.bonds?.length) return;
  const k = Math.pow(.5, dt / 1800);
  for (const b of owner.bonds) { b.trust *= k; b.affinity *= k; b.fear *= k; b.hostility *= k; }
  owner.bonds = owner.bonds.filter(b => strength(b) > .02);
}

/** いちばん親しい相手（いれば）。 */
export function closest(bonds: readonly Bond[] | undefined, alive: (id: number) => boolean) {
  let best: Bond | undefined;
  for (const b of bonds ?? []) if (alive(b.id) && b.affinity + b.trust * .5 > (best ? best.affinity + best.trust * .5 : .15)) best = b;
  return best;
}

/** 避けたい相手か（敵意か恐れが強い）。 */
export const avoids = (b: Bond | undefined) => !!b && (b.hostility > .35 || b.fear > .4);

export function validBonds(v: unknown) {
  return v === undefined || Array.isArray(v) && v.length <= MAX_BONDS && v.every(b => b && Number.isInteger(b.id) &&
    [b.trust, b.affinity, b.fear, b.hostility, b.seen].every(Number.isFinite));
}

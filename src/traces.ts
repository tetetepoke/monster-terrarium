// 生命の痕跡と土（PROJECT LIVING WORLD Phase 6・7）：
// - 土の栄養：亡きがらや糞が分解されると増え、植物が育つと少しずつ減る。栄養の多い土では植物がよく育つ。
// - 獣道：よく通る場所は踏み固められ、草が育ちにくくなり、道として見える。通らなくなると草が戻る。
// 粗い格子（2m四方）で持ち、保存データには小数2桁に丸めて入れる。

import type { Point } from './world';

export const CELL = 2;
export type Traces = { half: number; size: number; soil: number[]; trail: number[] };
/** 亡きがら：その場で少しずつ分解され、土の栄養になる。肉食・雑食の生き物が食べることもある。 */
export type Carcass = Point & { amount: number; t: number; species: number };

export function makeTraces(half: number): Traces {
  const size = Math.ceil(half * 2 / CELL);
  return { half, size, soil: new Array(size * size).fill(1), trail: new Array(size * size).fill(0) };
}

/** 開拓で島が広がったときは、格子を作り直して元の値を移す。 */
export function fitTraces(t: Traces | undefined, half: number): Traces {
  if (t && t.half === half && t.soil.length === t.size * t.size) return t;
  const next = makeTraces(half);
  if (t) for (let i = 0; i < t.size; i++) for (let j = 0; j < t.size; j++) {
    const x = -t.half + (i + .5) * CELL, z = -t.half + (j + .5) * CELL, k = cellOf(next, { x, z });
    if (k >= 0) { next.soil[k] = t.soil[i * t.size + j] ?? 1; next.trail[k] = t.trail[i * t.size + j] ?? 0; }
  }
  return next;
}

export function cellOf(t: Traces, p: Point) {
  const i = Math.floor((p.x + t.half) / CELL), j = Math.floor((p.z + t.half) / CELL);
  return i >= 0 && j >= 0 && i < t.size && j < t.size ? i * t.size + j : -1;
}
export const soilAt = (t: Traces | undefined, p: Point) => { if (!t) return 1; const k = cellOf(t, p); return k < 0 ? 1 : t.soil[k]; };
export const trailAt = (t: Traces | undefined, p: Point) => { if (!t) return 0; const k = cellOf(t, p); return k < 0 ? 0 : t.trail[k]; };

/** 土に栄養を足す（0.3〜2の範囲）。 */
export function enrich(t: Traces, p: Point, amount: number) {
  const k = cellOf(t, p);
  if (k >= 0) t.soil[k] = Math.max(.3, Math.min(2, t.soil[k] + amount));
}

/** 足跡：歩いた分だけ踏み固まる（重い体ほど強く）。 */
export function tread(t: Traces, p: Point, weight: number, dt: number) {
  const k = cellOf(t, p);
  if (k >= 0) t.trail[k] = Math.min(1, t.trail[k] + dt * .0035 * weight);
}

/** 時間の経過：獣道は通らなければ草が戻り（約20分で半分）、土の栄養はゆっくり平均へ戻る。 */
export function weather(t: Traces, dt: number) {
  const fade = Math.pow(.5, dt / 1200), settle = dt * .00004;
  for (let k = 0; k < t.trail.length; k++) {
    t.trail[k] *= fade;
    t.soil[k] += (1 - t.soil[k]) * settle;
  }
}

/** 植物の育ちやすさへの影響：栄養の多い土ほどよく育ち、踏み固められた道では育ちにくい。 */
export const growthFactor = (t: Traces | undefined, p: Point) => Math.max(.25, Math.min(1.5, soilAt(t, p) * (1 - trailAt(t, p) * .7)));

/** 保存用に丸める（データを小さく保つ）。 */
export function packTraces(t: Traces): Traces {
  return { half: t.half, size: t.size, soil: t.soil.map(v => Math.round(v * 100) / 100), trail: t.trail.map(v => Math.round(v * 100) / 100) };
}

export function validTraces(v: unknown): v is Traces {
  const t = v as Traces;
  return !!t && Number.isFinite(t.half) && Number.isInteger(t.size) && Array.isArray(t.soil) && Array.isArray(t.trail) &&
    t.soil.length === t.size * t.size && t.trail.length === t.size * t.size && t.soil.every(Number.isFinite) && t.trail.every(Number.isFinite);
}

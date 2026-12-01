// 保存データの形式・検証・旧形式からの移行。IndexedDBに依存しないため、Nodeのテストからも読み込める。
import { lifeOf, type Creature, type State } from './ecosystem';
import { fields, type Settings } from './world';

export const SNAPSHOT_VERSION = 2;
export type Snapshot = { version: 2; seed: number; settings: Settings; born: number; saved: number; state: State };

const finite = (...values: unknown[]) => values.every(Number.isFinite);

function validSettings(s: Settings | undefined) {
  return !!s && Number.isInteger(s.biome) && s.biome >= 0 && s.biome < 12 &&
    fields.every(([key, , min, max]) => Number.isFinite(s[key]) && s[key] >= min && s[key] <= max);
}

/** 版1・版2の共通部分の検証。 */
function validBase(v: unknown): v is { version: number; seed: number; born: number; saved: number; settings: Settings; state: State } {
  if (!v || typeof v !== 'object') return false;
  const s = v as Snapshot;
  return Number.isInteger(s.seed) && finite(s.born, s.saved) && validSettings(s.settings) &&
    !!s.state && finite(s.state.elapsed) && Array.isArray(s.state.food) && Array.isArray(s.state.creatures) &&
    s.state.food.every(f => f && finite(f.x, f.z, f.amount)) &&
    s.state.creatures.every(c => c && finite(c.x, c.z, c.id, c.hunger, c.thirst, c.fatigue, c.angle, c.genes?.size,
      c.genes?.hue, c.genes?.speed, c.genes?.lifespan, c.target?.x, c.target?.z) && !!c.memory);
}

/** 現在の形式（版2）として読み込めるか。 */
export function valid(v: unknown): v is Snapshot {
  if (!validBase(v) || v.version !== 2) return false;
  const s = v.state;
  return Number.isInteger(s.nextId) && !!s.history && finite(s.history.births, s.history.deaths, s.history.generation) &&
    Array.isArray(s.history.log) &&
    s.creatures.every(c => finite(c.age, c.generation, c.offspring, c.cooldown, c.fertility) && Array.isArray(c.parents) &&
      c.id < s.nextId);
}

/** 読み込めるか（版1は移行してから使う）。 */
export function readable(v: unknown) {
  return valid(v) || (validBase(v) && v.version === 1);
}

/**
 * 版1（Phase 2の試作）の保存データを版2へ移行する。元のデータは変更しない。
 * 版1の年齢は経過秒数そのもので、寿命の概念がなかった。そのまま使うと移行直後に全個体が老衰するため、
 * 各個体を若い成体の年齢へ置き換える。位置・遺伝子・欲求・記憶はそのまま残す。
 */
export function migrate(v: unknown): Snapshot | undefined {
  if (valid(v)) return v;
  if (!validBase(v) || v.version !== 1) return undefined;
  const copy = JSON.parse(JSON.stringify(v)) as { seed: number; born: number; saved: number; settings: Settings; state: State };
  const creatures: Creature[] = copy.state.creatures.map(c => ({
    ...c,
    age: lifeOf(c.genes) * (.26 + ((c.id * .137) % .28)),
    health: Math.max(.5, Math.min(1, Number.isFinite(c.health) ? c.health : 1)),
    fertility: 0,
    generation: 1,
    parents: [],
    offspring: 0,
    cooldown: 20 + (c.id * 7) % 30,
  }));
  return {
    version: 2, seed: copy.seed, settings: copy.settings, born: copy.born, saved: copy.saved,
    state: {
      elapsed: copy.state.elapsed, food: copy.state.food, creatures,
      nextId: creatures.reduce((m, c) => Math.max(m, c.id + 1), 0),
      history: { births: 0, deaths: 0, generation: 1, log: [] },
    },
  };
}

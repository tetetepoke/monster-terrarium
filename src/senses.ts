// 感覚器官（PROJECT LIVING WORLD Phase 3）：生き物は世界全体を知っているのではなく、
// 見えたもの・聞こえたもの・匂ったもの・覚えているものだけで判断する。
// 視野は向きと角度と距離で決まり、木や岩にさえぎられる。夜は夜目の利く生き物ほどよく見える。
// 音は動きの大きさと速さで遠くまで届き、距離で弱まる。匂いは風下へ遠く届き、風上へはほとんど届かない。

import { archetype } from './bestiary';
import type { Genome } from './ecosystem';
import type { Point } from './world';

export type SenseProfile = {
  /** 昼間に見える距離（m）。 */ sight: number;
  /** 視野の角度（ラジアン、全体）。 */ fov: number;
  /** 聞こえる距離（m、ふつうの大きさの生き物が歩く音）。 */ hearing: number;
  /** 匂いが届く距離（m、無風）。 */ smell: number;
  /** 夜目（0〜1）。1なら夜も昼と同じくらい見える。 */ night: number;
  /** 体のまわりで、向きに関係なく気づく距離（接触・振動、m）。 */ touch: number;
};

/** 体のつくり（図鑑の型）と遺伝子から、種ごと・個体ごとの感覚を決める。 */
export function senseProfile(g: Genome, nocturnal: boolean): SenseProfile {
  const form = archetype(g.form);
  const mode = form?.mode ?? (g.wings ? 'bird' : g.fins && g.legs === 0 ? 'fish' : g.legs === 2 ? 'biped' : 'quad');
  const base: Record<string, [number, number, number, number]> = {
    // 見える距離, 視野（度）, 聞こえる距離, 匂いの距離
    bird: [20, 300, 12, 4], quad: [13, 220, 14, 14], biped: [15, 180, 12, 7], lizard: [9, 200, 8, 9], dino: [14, 200, 12, 14],
    frog: [7, 260, 10, 5], serpent: [6, 180, 6, 15], fish: [7, 270, 8, 9], insect: [5, 300, 6, 10], spider: [5, 300, 9, 6],
    tentacle: [6, 300, 6, 8], blob: [3, 360, 4, 8],
  };
  const [sight, fov, hearing, smell] = base[mode] ?? base.quad;
  const snout = form?.look.snout ?? .3;
  return {
    sight: sight * (.8 + g.eyeSize * .4) * (g.eyes > 2 ? 1.1 : 1),
    fov: Math.min(Math.PI * 2, fov / 180 * Math.PI * (g.eyes > 2 ? 1.15 : 1)),
    hearing: hearing * (.75 + g.ears * .5),
    smell: smell * (.8 + snout * .6),
    night: nocturnal ? .85 : mode === 'bird' ? .15 : .3,
    touch: 1.6,
  };
}

type Body = Point & { angle: number };
type Obstacle = Point & { radius: number };

/** 視線が木や岩にさえぎられるか（約0.8mごとに確かめる。小さな岩は低いので遮らない）。 */
export function lineBlocked(from: Point, to: Point, obstacles: readonly Obstacle[]) {
  const d = Math.hypot(to.x - from.x, to.z - from.z);
  if (d < 1.2) return false;
  const near = obstacles.filter(o => o.radius > .35 &&
    Math.abs((o.x - from.x) * (to.z - from.z) - (o.z - from.z) * (to.x - from.x)) / d < o.radius + .1);
  if (!near.length) return false;
  for (let s = .8; s < d - .6; s += .8) {
    const x = from.x + (to.x - from.x) * s / d, z = from.z + (to.z - from.z) * s / d;
    if (near.some(o => (x - o.x) ** 2 + (z - o.z) ** 2 < o.radius * o.radius)) return true;
  }
  return false;
}

export type SenseWorld = { daylight: number; fog: number; windAngle: number; wind: number; obstacles: readonly Obstacle[] };

/** 見えるか：視野の中で、明るさと霧に応じた距離より近く、何にもさえぎられていない。体のすぐそばは向きに関係なく気づく。 */
export function sees(me: Body, p: SenseProfile, target: Point, size: number, w: SenseWorld) {
  const dx = target.x - me.x, dz = target.z - me.z, d = Math.hypot(dx, dz);
  if (d < p.touch) return true;
  const light = p.night + (1 - p.night) * w.daylight;
  const range = p.sight * light * (1 - w.fog * .6) * (.75 + Math.min(1.5, size) * .3);
  if (d > range) return false;
  const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - me.angle), Math.cos(Math.atan2(dx, dz) - me.angle)));
  if (off > p.fov / 2) return false;
  return !lineBlocked(me, target, w.obstacles);
}

/** 聞こえるか：動いている生き物の足音。大きな体・速い動きほど遠くまで届く。 */
export function hears(me: Point, p: SenseProfile, target: Point, size: number, speed: number) {
  if (speed < .05) return false;
  const loud = Math.min(2.5, size) * Math.min(2.2, .5 + speed * .45);
  return Math.hypot(target.x - me.x, target.z - me.z) < p.hearing * loud;
}

/** 匂うか：風下（相手から自分へ風が吹いている）ほど遠く、風上ほど近くまでしか届かない。 */
export function smells(me: Point, p: SenseProfile, target: Point, w: SenseWorld) {
  const dx = me.x - target.x, dz = me.z - target.z, d = Math.hypot(dx, dz);
  if (d < 1) return true;
  const along = Math.cos(Math.atan2(dx, dz) - w.windAngle);
  return d < p.smell * Math.max(.25, 1 + w.wind * along * 1.2);
}

/** 気づくか（見える・聞こえる・匂う、のいずれか）。どの感覚で気づいたかも返す。 */
export function notice(me: Body, p: SenseProfile, target: Point, size: number, speed: number, w: SenseWorld): 'sight' | 'sound' | 'smell' | undefined {
  if (sees(me, p, target, size, w)) return 'sight';
  if (hears(me, p, target, size, speed)) return 'sound';
  if (smells(me, p, target, w)) return 'smell';
  return undefined;
}

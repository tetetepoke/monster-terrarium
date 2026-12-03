// 自然な移動（PROJECT LIVING WORLD Phase 1）：速さは加速度の上限つきで変わり、向きは旋回の速さの上限つきで変わる。
// 位置の計算はシミュレーション側の固定ステップで行い、乱数は使わない（決定論を保つ）。

export type Gait = 'still' | 'walk' | 'trot' | 'run';

/** 角度の差（-π〜π）。 */
export const angleDelta = (from: number, to: number) => {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** 向きを目標へ、1ステップで最大 rate*dt だけ回す。 */
export function turnToward(heading: number, target: number, rate: number, dt: number) {
  const d = angleDelta(heading, target), max = rate * dt;
  return heading + Math.max(-max, Math.min(max, d));
}

/**
 * 旋回の速さ（ラジアン/秒）。小さく軽い体ほど素早く向きを変え、逃げるときや狩りのときは急に曲がれる。
 * 飛んでいる個体は大きな弧を描く。
 */
export function turnRate(radius: number, urgent: boolean, flying: boolean) {
  const base = 6.2 / (.55 + radius * 1.4);
  return base * (urgent ? 1.7 : 1) * (flying ? .55 : 1);
}

/** 加速度と減速度（m/s²）。急ぐときは強く、大きな体ほど鈍い。 */
export function acceleration(radius: number, urgent: boolean) {
  const base = 3.4 / (.6 + radius);
  return { up: base * (urgent ? 2.2 : 1), down: base * 2.4 };
}

/**
 * 次の速さ。目標の速さへ加速度の上限つきで近づける。
 * 曲がる角が大きいほど速さを落とし（急な方向転換で横滑りしないように）、目的地の手前でも速さを落とす。
 */
export function nextSpeed(current: number, wanted: number, turning: number, remaining: number, dt: number, accel: { up: number; down: number }) {
  const bend = Math.max(.3, Math.cos(Math.min(Math.PI / 2, Math.abs(turning))));
  const arrive = remaining < 1.4 ? Math.max(.3, remaining / 1.4) : 1;
  const goal = wanted * bend * arrive;
  if (goal > current) return Math.min(goal, current + accel.up * dt);
  return Math.max(goal, current - accel.down * dt);
}

/** 速さから歩き方を決める（描画の歩調と体の傾きに使う）。 */
export function gaitOf(speed: number, base: number): Gait {
  if (speed < .05) return 'still';
  const ratio = speed / Math.max(.2, base);
  return ratio > 2 ? 'run' : ratio > 1.35 ? 'trot' : 'walk';
}

import type { Point } from './world';

const MAX_SITES = 6;
const RETENTION = 240;
type Site = Point & { time: number; value: number };
export type Experience = { foodSites?: Site[]; riskSites?: Site[] };

const recentValue = (site: Site, now: number) =>
  site.value * Math.max(0, 1 - Math.max(0, now - site.time) / RETENTION);
const nearby = (a: Point, b: Point, radius: number) => Math.hypot(a.x - b.x, a.z - b.z) < radius;

export function rememberSite(memory: Experience, kind: keyof Experience, point: Point, value: number, now: number) {
  const sites = memory[kind] ?? [];
  const old = sites.find(site => nearby(site, point, kind === 'foodSites' ? .1 : 2));
  if (old && Math.sign(old.value) === Math.sign(value) && now - old.time < 10) return;
  const next = Math.max(-1, Math.min(1, (old ? recentValue(old, now) * .55 : 0) + value));
  memory[kind] = [{ x: point.x, z: point.z, time: now, value: next },
    ...sites.filter(site => site !== old && now - site.time < RETENTION)].slice(0, MAX_SITES);
}

export function foodExperience(memory: Experience, point: Point, now: number) {
  const site = memory.foodSites?.find(site => nearby(site, point, .1));
  return site ? recentValue(site, now) : 0;
}

export function knownRisk(memory: Experience, point: Point, now: number) {
  let risk = 0;
  for (const site of memory.riskSites ?? []) {
    const falloff = Math.max(0, 1 - Math.hypot(point.x - site.x, point.z - site.z) / 5);
    risk = Math.max(risk, recentValue(site, now) * falloff);
  }
  return risk;
}

export function validSites(value: unknown) {
  return value === undefined || Array.isArray(value) && value.length <= MAX_SITES && value.every(site =>
    site && [site.x, site.z, site.time, site.value].every(Number.isFinite) &&
    site.time >= 0 && Math.abs(site.value) <= 1);
}

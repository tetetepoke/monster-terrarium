// 家系の記録（PROJECT LIVING WORLD Phase 5）：個体ごとの永続ID・親・誕生・死亡・人生の出来事を、
// 亡くなったあとも残す。保存データが大きくなりすぎないよう、件数の上限を超えたら、
// お気に入り（とその祖先・子孫）と生きている個体の家族を残し、古くて遠い記録から忘れる。

export type LifeMoment = { t: number; kind: LifeKind; detail?: string };
export type LifeKind = 'born' | 'hatched' | 'arrived' | 'grown' | 'independent' | 'firstHunt' | 'nest' | 'mate' | 'child' | 'leader' | 'elder' | 'died';
export type Record = {
  id: number; species: number; parents: number[]; generation: number; born: number; died?: number; cause?: string;
  /** 人生の出来事（最大 MAX_MOMENTS 件）。 */ life: LifeMoment[];
};
export type Lineage = { [id: string]: Record };
export const MAX_RECORDS = 900, MAX_MOMENTS = 24;

export function addRecord(book: Lineage, r: Omit<Record, 'life'>, first: LifeKind, t: number) {
  if (book[r.id]) return book[r.id];
  const rec: Record = { ...r, life: [{ t, kind: first }] };
  book[r.id] = rec;
  for (const p of r.parents) if (book[p]) moment(book, p, { t, kind: 'child', detail: String(r.id) });
  return rec;
}

/** 人生の出来事を残す（同じ種類の出来事は、子・つがい以外は最初の1回だけ）。 */
export function moment(book: Lineage, id: number, m: LifeMoment) {
  const rec = book[id];
  if (!rec) return;
  if (m.kind !== 'child' && m.kind !== 'mate' && rec.life.some(x => x.kind === m.kind)) return;
  rec.life.push(m);
  if (rec.life.length > MAX_MOMENTS) rec.life.splice(1, rec.life.length - MAX_MOMENTS);
}

export function recordDeath(book: Lineage, id: number, t: number, cause: string) {
  const rec = book[id];
  if (!rec || rec.died !== undefined) return;
  rec.died = t; rec.cause = cause;
  moment(book, id, { t, kind: 'died', detail: cause });
}

export const childrenOf = (book: Lineage, id: number) => Object.values(book).filter(r => r.parents.includes(id));
export function ancestors(book: Lineage, id: number, depth = 3): Record[] {
  const out: Record[] = [];
  let level = [id];
  for (let d = 0; d < depth; d++) {
    level = level.flatMap(x => book[x]?.parents ?? []).filter(x => book[x]);
    out.push(...level.map(x => book[x]));
  }
  return out;
}
export function descendants(book: Lineage, id: number, depth = 3): Record[] {
  const out: Record[] = [];
  let level = [id];
  for (let d = 0; d < depth; d++) {
    level = level.flatMap(x => childrenOf(book, x).map(r => r.id));
    out.push(...level.map(x => book[x]));
  }
  return out;
}

/**
 * 件数を上限に収める：生きている個体、その親・祖父母・子・孫、お気に入りとその家系は残し、
 * それ以外の亡くなった個体を、亡くなった時刻の古い順に忘れる。
 */
export function prune(book: Lineage, alive: readonly number[], favorites: readonly number[]) {
  const ids = Object.keys(book);
  if (ids.length <= MAX_RECORDS) return;
  const keep = new Set<number>();
  for (const id of alive) { keep.add(id); for (const r of ancestors(book, id, 2)) keep.add(r.id); }
  for (const id of favorites) {
    keep.add(id);
    for (const r of ancestors(book, id, 4)) keep.add(r.id);
    for (const r of descendants(book, id, 4)) keep.add(r.id);
  }
  const removable = Object.values(book).filter(r => !keep.has(r.id) && r.died !== undefined).sort((a, b) => (a.died ?? 0) - (b.died ?? 0));
  for (const r of removable) {
    if (Object.keys(book).length <= MAX_RECORDS * .85) break;
    delete book[r.id];
  }
}

export function validLineage(v: unknown) {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object') return false;
  return Object.values(v as Lineage).every(r => r && Number.isInteger(r.id) && Array.isArray(r.parents) && Array.isArray(r.life) && Number.isFinite(r.born));
}

// 世界の分岐（P13-08）。保存した世界から、環境の条件を変えて別の歴史を始める。純粋な関数。
import { fields } from './world';
import type { Snapshot } from './snapshot';

/** 分岐で変えられる環境の条件。地形の形を決める項目（水域・起伏・広さなど）は変えない（島と生き物がずれないように）。 */
export const BRANCH_FIELDS=['temperature','humidity','food','mutation','evolution','disasters','seasons'] as const;
export type BranchChanges=Partial<Record<typeof BRANCH_FIELDS[number],number>>;

/** 保存した世界 source から分岐した新しい世界を作る。元の世界は変えない。 */
export function branchSnapshot(source:Snapshot,from:string,changes:BranchChanges,now:number):Snapshot{
  const copy:Snapshot=JSON.parse(JSON.stringify(source));
  for(const key of BRANCH_FIELDS){
    const value=changes[key];
    if(value===undefined||!Number.isFinite(value))continue;
    const [, , min, max]=fields.find(f=>f[0]===key)!;
    copy.settings[key]=Math.min(max,Math.max(min,Math.round(value)));
  }
  // 別の世界として扱う（古いタブの自動保存が分岐を上書きしないよう、誕生時刻を新しくする）。
  copy.born=now;copy.saved=now;
  copy.state.master={...(copy.state.master??{scale:1}),branch:{from,at:copy.state.elapsed}};
  return copy;
}

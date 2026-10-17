import type { Workload } from '@azmuth-hld/contracts';
/** Physical replica declarations are shared; duplicate declarations are one copy. */
export function writeCopyCount(active:readonly Workload[], selected:Workload):number {
  const rules=active.flatMap(workload => workload.replication ?? []);
  const primaries=new Set(rules.filter(rule => selected.path.includes(rule.primary)).map(rule => rule.primary));
  if (primaries.size !== 1) return 0;
  const primary=[...primaries][0];
  return 1+new Set(rules.filter(rule => rule.primary===primary).map(rule => rule.replica)).size;
}

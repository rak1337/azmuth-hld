import type { Workload } from '@azmuth-hld/contracts';
/** Physical replica declarations are shared; duplicate declarations are one copy. */
export function writeCopyCount(active:readonly Workload[], selected:Workload):number {
  const rules=active.flatMap(workload => workload.replication ?? []);
  const primaries=new Set(rules.filter(rule => selected.path.includes(rule.primary)).map(rule => rule.primary));
  if (primaries.size !== 1) return 0;
  const primary=[...primaries][0];
  return 1+new Set(rules.filter(rule => rule.primary===primary).map(rule => rule.replica)).size;
}

/** A policy must fit every replica group visited by this path. */
export function readCopyCount(active:readonly Workload[],selected:Workload):number {
  const rules=active.flatMap(workload => workload.replication ?? []);
  const groups=new Set(rules.filter(rule => [...selected.path,...(selected.failover ?? []).map(item => item.backup)].some(id => id===rule.replica || id===rule.primary)).map(rule => rule.primary));
  return groups.size ? Math.min(...[...groups].map(primary => 1+new Set(rules.filter(rule => rule.primary===primary).map(rule => rule.replica)).size)) : 0;
}

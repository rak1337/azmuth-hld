import { collectedBrokerRestarts,validBrokerRestarts } from './settings/brokerRestartSettings';
import { workloadHops } from './workloadWiring';
import type { Workload, DependencyOutage, Graph } from '@azmuth-hld/contracts';
/** Capture shared wire/replica/outage assumptions without borrowing a peer's demand or payload. */
export function materializePattern(active: readonly Workload[], selected: Workload, graph?:Graph): Workload {
  const all=active.includes(selected) ? active : [...active,selected];
  const hops=workloadHops(selected);
  const unique=hops.filter((hop,index) => hops.findIndex(item => item.from===hop.from && item.to===hop.to)===index);
  const shared=all.flatMap(workload => workload.link_delays ?? []);
  const link_delays=unique.flatMap(hop => {
    const declared=shared.filter(link => link.from===hop.from && link.to===hop.to);
    const own=selected.link_delays?.find(link => link.from===hop.from && link.to===hop.to);
    const owner=declared[0] ?? own;
    if (!owner) return [];
    const signature=(link:typeof owner) => JSON.stringify([link.latency_ms,link.cross_region_ms ?? 0,link.bandwidth_bytes_per_sec ?? null]);
    if (declared.some(link => signature(link)!==signature(owner))) throw new Error('Resolve conflicting shared wire settings before saving this pattern.');
    return [{ ...owner,payload_bytes:own?.payload_bytes ?? 0 }];
  });
  const declaredReplicas=all.flatMap(workload => workload.replication ?? []).filter(rule => [...selected.path,...(selected.physical_read_quorum?.targets ?? []),...(selected.failover ?? []).map(item => item.backup)].some(node => node===rule.primary || node===rule.replica));
  const owners=new Map<string,string>();
  for (const rule of declaredReplicas) {
    const signature=JSON.stringify([rule.primary,rule.lag_ms]);
    if (owners.has(rule.replica) && owners.get(rule.replica)!==signature) throw new Error('Resolve conflicting shared replica settings before saving this pattern.');
    owners.set(rule.replica,signature);
  }
  const replication=declaredReplicas.filter((rule,index,rules) => rules.findIndex(item => item.primary===rule.primary && item.replica===rule.replica)===index).map(rule => ({ ...rule }));
  const outages:DependencyOutage[]=[];
  for (const node_id of new Set([...selected.path,...(selected.physical_read_quorum?.targets ?? []),...(selected.failover ?? []).map(rule => rule.backup),...replication.flatMap(rule => [rule.primary,rule.replica])])) {
    const windows=all.flatMap(workload => workload.outages ?? []).filter(outage => outage.node_id===node_id).sort((a,b) => a.start_ms-b.start_ms);
    for (const window of windows) {
      const last=outages.at(-1);
      if (last?.node_id===node_id && window.start_ms<=last.end_ms) last.end_ms=Math.max(last.end_ms,window.end_ms);
      else outages.push({ ...window });
    }
  }
  if (replication.length>32 || outages.length>32) throw new Error('This pattern exceeds the saved replica or outage limit. Simplify its shared assumptions before saving.');
  const broker_restarts=collectedBrokerRestarts(all,selected.path);
  if (!validBrokerRestarts(broker_restarts,selected.path)) throw new Error('Resolve overlapping broker restarts before saving this pattern.');
  const sharded=Boolean(selected.sharded || all.some(workload => workload.sharded || workload.partition_key || workload.partition_key_space) && graph?.nodes.some(node => node.kind==='database' && selected.path.includes(node.id)));
  return { ...selected,sharded,link_delays,replication,outages,broker_restarts:broker_restarts.length ? broker_restarts : undefined };
}

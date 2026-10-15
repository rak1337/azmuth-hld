import type { LinkDelay, Workload } from '@azmuth-hld/contracts';
const sameHop = (a: LinkDelay, b: LinkDelay) => a.from === b.from && a.to === b.to;
const physical = (link: LinkDelay) => ({ latency_ms: link.latency_ms, cross_region_ms: link.cross_region_ms ?? 0, bandwidth_bytes_per_sec: link.bandwidth_bytes_per_sec ?? null });

/** Physical wire edits affect every explicit declaration; payload remains workload-specific. */
export function updateSharedLinks(workloads: readonly Workload[], id: string, links: LinkDelay[]): Workload[] {
  return workloads.map(workload => workload.id === id ? { ...workload, link_delays: links } : {
    ...workload,
    link_delays: workload.link_delays?.map(link => {
      const changed = links.find(candidate => sameHop(candidate, link));
      return changed ? { ...link, ...physical(changed) } : link;
    }),
  });
}

/** An added profile joins the active run's existing wire assumptions without borrowing its payload. */
export function joinSharedWires(workloads: readonly Workload[], incoming: Workload): Workload {
  const active = workloads.flatMap(workload => workload.link_delays ?? []);
  return { ...incoming, link_delays: incoming.link_delays?.map(link => {
    const shared = active.find(candidate => sameHop(candidate, link));
    return shared ? { ...link, ...physical(shared) } : link;
  }) };
}

/** A saved profile joins the current physical replica delay for an already declared pair. */
export function joinSharedReplication(active: readonly Workload[], incoming: Workload): Workload {
  const rules=active.flatMap(workload => workload.replication ?? []);
  return { ...incoming,replication:incoming.replication?.map(rule => {
    const current=rules.find(item => item.primary===rule.primary && item.replica===rule.replica);
    return current ? { ...rule,lag_ms:current.lag_ms } : { ...rule };
  }) };
}

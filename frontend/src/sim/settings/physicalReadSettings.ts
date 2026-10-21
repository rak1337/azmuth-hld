import type { Graph, Workload } from '@azmuth-hld/contracts';

type Policy = NonNullable<Workload['physical_read_quorum']>;

/** Choices come only from real read wires within one drawn copy group. Rust audits execution. */
export function physicalReadTargets(graph: Graph, workload: Pick<Workload, 'path'>): string[] {
  const caller = workload.path.at(-2), target = workload.path.at(-1);
  if (!caller || !target || workload.path.filter(id => id === caller).length !== 1) return [];
  if (!graph.nodes.some(node => node.id === caller && (node.kind === 'service' || node.kind === 'worker'))) return [];
  const owners = graph.edges.filter(edge => edge.relationship === 'replicates_to' && edge.target === target).map(edge => edge.source);
  if (new Set(owners).size > 1) return [];
  const primary = owners[0] ?? target;
  const copies = new Set([primary, ...graph.edges.filter(edge => edge.relationship === 'replicates_to' && edge.source === primary).map(edge => edge.target)]);
  return graph.nodes.filter(node => node.kind === 'database' && copies.has(node.id) && graph.edges.some(edge => edge.source === caller && edge.target === node.id && edge.relationship === 'reads_from')).map(node => node.id);
}

export function physicalReadConflict(workload: Workload): boolean {
  return workload.operation === 'write' || workload.read_quorum_copies != null || workload.read_consistency === 'primary_at_arrival' || workload.async_handoff != null || workload.retry != null || Boolean(workload.failover?.length || workload.circuit_breakers?.length || workload.backpressure?.length);
}

/** Capture the group's visibility assumptions so loading this pattern alone retains its group. */
export function withPhysicalRead(graph: Graph, workloads: readonly Workload[], workload: Workload, policy: Policy | undefined): Workload {
  if (!policy) return { ...workload, physical_read_quorum: undefined };
  const target = workload.path.at(-1)!;
  const primary = graph.edges.find(edge => edge.relationship === 'replicates_to' && edge.target === target)?.source ?? target;
  const active = workloads.flatMap(item => item.replication ?? []);
  const replication = [...(workload.replication ?? [])];
  for (const edge of graph.edges.filter(edge => edge.relationship === 'replicates_to' && edge.source === primary)) {
    if (replication.some(rule => rule.primary === primary && rule.replica === edge.target)) continue;
    const shared = active.find(rule => rule.primary === primary && rule.replica === edge.target);
    replication.push({ primary, replica: edge.target, lag_ms: shared?.lag_ms ?? 0 });
  }
  return { ...workload, operation: 'read', physical_read_quorum: { ...policy, targets: [...policy.targets] }, replication };
}

export function validPhysicalReadShape(value: unknown, path: readonly string[] | undefined): value is Policy {
  if (!value || typeof value !== 'object' || !path || path.length < 2) return false;
  const policy = value as Partial<Policy>;
  return Array.isArray(policy.targets) && policy.targets.length > 0 && policy.targets.length <= 8 && policy.targets.every(id => typeof id === 'string' && id.length > 0) && new Set(policy.targets).size === policy.targets.length && policy.targets.includes(path.at(-1)!) && Number.isInteger(policy.required_replies) && policy.required_replies! >= 1 && policy.required_replies! <= policy.targets.length && Number.isSafeInteger(policy.response_payload_bytes) && policy.response_payload_bytes! >= 0 && policy.response_payload_bytes! <= 1_073_741_824;
}

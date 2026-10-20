import type { WorkloadMetrics } from '@azmuth-hld/contracts';

const causes = [
  ['read_quorum_unavailable','Read quorum unavailable'],
  ['broker_message_lost','Broker message loss'],
  ['queue_full','Queue capacity'],
  ['queue_timeout','Queue waiting deadline'],
  ['unavailable','Declared outage'],
  ['deadline','Workflow deadline'],
  ['circuit_open','Circuit refusal'],
  ['consumer_ack_timeout','Consumer acknowledgement budget'],
  ['consumer_visibility_timeout','Consumer visibility lease'],
] as const;
type Cause = typeof causes[number][0];
type Counts = Record<Cause,number>;

/** Workload counters are terminal outcomes; station failures may include recovered attempts. */
function terminalCounts(workload: WorkloadMetrics): Counts | null {
  const counts = workload.rejection_counts;
  if (!counts && workload.rejected > 0) return null;
  const normalized = Object.fromEntries(causes.map(([key]) => [key,counts?.[key] ?? 0])) as Counts;
  if (Object.values(normalized).some(value => !Number.isSafeInteger(value) || value < 0) ||
      Object.values(normalized).reduce((sum,value) => sum+value,0) !== workload.rejected) return null;
  return normalized;
}

export function workloadFailureComparison(before: WorkloadMetrics, after: WorkloadMetrics): string {
  const a=terminalCounts(before),b=terminalCounts(after);
  if (!a || !b) return `Terminal failure breakdown: current ${a ? 'available' : 'unavailable'}, doubled workers ${b ? 'available' : 'unavailable'}. Causes are not reconstructed from replay or component attempts.`;
  const changes=causes.filter(([key]) => a[key]>0 || b[key]>0).map(([key,label]) => `${label}: ${a[key]} → ${b[key]}`);
  return changes.length ? `Terminal failures — ${changes.join('; ')}. Recovered attempts are excluded.` : 'No terminal failures in either run.';
}

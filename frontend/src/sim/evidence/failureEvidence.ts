import type { TraceEvent, WorkloadMetrics } from '@azmuth-hld/contracts';

type Reason = NonNullable<TraceEvent['rejection_reason']>;
export const failureLabels = {
  queue_full: { summary: 'queue full', comparison: 'Queue capacity' },
  queue_timeout: { summary: 'queue timeout', comparison: 'Queue waiting deadline' },
  unavailable: { summary: 'unavailable', comparison: 'Declared outage' },
  deadline: { summary: 'end-to-end deadline', comparison: 'Workflow deadline' },
  circuit_open: { summary: 'circuit open', comparison: 'Circuit refusal' },
  consumer_ack_timeout: { summary: 'consumer acknowledgement deadline', comparison: 'Consumer acknowledgement budget' },
  consumer_visibility_timeout: { summary: 'consumer visibility lease exhausted', comparison: 'Consumer visibility lease' },
  broker_message_lost: { summary: 'broker message lost', comparison: 'Broker message loss' },
  read_quorum_unavailable: { summary: 'read quorum unavailable', comparison: 'Read quorum unavailable' },
  call_timeout: { summary: 'wire timeout', comparison: 'Wire timeout and retries' },
} satisfies Record<Reason, { summary: string; comparison: string }>;
export const failureCauses = Object.keys(failureLabels) as Reason[];
type Counts = Record<Reason, number>;

/** Terminal workflow causes must reconcile; component failures and replay are separate populations. */
export function terminalFailureCounts(workload: WorkloadMetrics): Counts | null {
  if (!Number.isSafeInteger(workload.rejected) || workload.rejected < 0) return null;
  const counts = workload.rejection_counts;
  if (!counts && workload.rejected > 0) return null;
  const core = ['queue_full', 'queue_timeout', 'unavailable'] as const;
  if (counts && (!core.every(key => Number.isSafeInteger(counts[key])) || Object.values(counts).some(value => !Number.isSafeInteger(value) || value < 0))) return null;
  const normalized = Object.fromEntries(failureCauses.map(key => [key, counts?.[key] ?? 0])) as Counts;
  if (Object.values(normalized).reduce((sum, value) => sum + value, 0) !== workload.rejected) return null;
  if (counts && Object.values(counts).reduce((sum, value) => sum + value, 0) !== workload.rejected) return null;
  return normalized;
}

const explanations = {
  read_quorum_unavailable: 'Not enough successful database replies to reach read quorum. Issued queries may still be running.',
  broker_message_lost: 'Broker record lost; the job failed. Already delivered processing may continue.',
  consumer_visibility_timeout: 'Visibility lease expired; delivery budget exhausted',
  consumer_ack_timeout: 'Consumer acknowledgement deadline expired; processing already finished',
  circuit_open: 'Circuit open; dependency call skipped',
  deadline: 'End-to-end deadline expired; request cancelled',
  unavailable: 'Dependency unavailable; request rejected',
  queue_timeout: 'Waiting deadline exceeded; request rejected',
  queue_full: 'Waiting line full; request rejected',
  call_timeout: 'Wire timeout passed with no retries left; the abandoned call may still be running',
} satisfies Record<Reason, string>;
export function rejectionExplanation(reason: TraceEvent['rejection_reason']): string {
  return reason == null ? 'Rejection cause unavailable in the observed trace' : explanations[reason] ?? 'Rejection cause unavailable in the observed trace';
}
